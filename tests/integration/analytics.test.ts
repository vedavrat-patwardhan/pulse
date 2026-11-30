import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping analytics tests: DATABASE_URL is not set.");

// All fixture dates are in the past (and not yesterday), so staleness rules apply as for historical days.
const D1 = "2026-11-10";
const D2 = "2026-11-11"; // no data at all
const D3 = "2026-11-12";
const date = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe.skipIf(!hasDb)("analytics summaries", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let analytics: typeof import("@/modules/analytics");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    analytics = await import("@/modules/analytics");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    const { db } = t;
    const uid = A.userId;

    // Plan with a completed gym, a skipped meal, an upcoming optional (not counted) and "work" (not counted).
    const plan = await db.dailyPlan.create({ data: { id: randomUUID(), userId: uid, localDate: date(D1) } });
    const act = (title: string, category: "gym" | "meal" | "work" | "run", status: "completed" | "skipped" | "upcoming", isOptional = false) =>
      db.plannedActivity.create({
        data: { id: randomUUID(), userId: uid, dailyPlanId: plan.id, title, category, status, isOptional, plannedStartMinute: 360, plannedEndMinute: 420 },
      });
    await act("Gym", "gym", "completed");
    await act("Run", "run", "completed");
    await act("Lunch", "meal", "skipped");
    await act("Stretch", "meal", "upcoming", true);
    await act("Work", "work", "completed");

    // Meals: one deleted entry must not count; fibre recorded on one entry only.
    const meal = await db.meal.create({ data: { id: randomUUID(), userId: uid, localDate: date(D1), type: "lunch", loggedAt: new Date(`${D1}T07:00:00Z`) } });
    const entry = (kcal: number, proteinG: number, fibreG: number | null, deletedAt: Date | null = null) =>
      db.mealEntry.create({
        data: { id: randomUUID(), userId: uid, mealId: meal.id, customName: "x", quantity: 1, unit: "serving", kcal, proteinG, carbsG: 10, fatG: 5, fibreG, loggedAt: new Date(`${D1}T07:00:00Z`), deletedAt },
      });
    await entry(500, 30, 4);
    await entry(700, 40, null);
    await entry(9999, 999, 99, new Date());

    await db.waterLog.createMany({
      data: [
        { id: randomUUID(), userId: uid, amountMl: 500, loggedAt: new Date(`${D1}T05:00:00Z`), localDate: date(D1) },
        { id: randomUUID(), userId: uid, amountMl: 750, loggedAt: new Date(`${D1}T09:00:00Z`), localDate: date(D1) },
        { id: randomUUID(), userId: uid, amountMl: 300, loggedAt: new Date(`${D1}T09:30:00Z`), localDate: date(D1), deletedAt: new Date() },
      ],
    });
    await db.sleepLog.create({
      data: { id: randomUUID(), userId: uid, wakeDate: date(D1), bedtimeAt: new Date(`${D1}T00:30:00Z`), wakeAt: new Date(`${D1}T01:30:00Z`), durationMin: 420 },
    });
    await db.stepLog.createMany({
      data: [
        { id: randomUUID(), userId: uid, localDate: date(D1), steps: 6000, source: "manual" },
        { id: randomUUID(), userId: uid, localDate: date(D1), steps: 7000, source: "device:watch" },
      ],
    });
    await db.dailyCheckIn.create({
      data: { id: randomUUID(), userId: uid, localDate: date(D1), energy: 4, mood: 2, checkedInAt: new Date(`${D1}T12:00:00Z`) },
    });
    await db.painLog.createMany({
      data: [
        { id: randomUUID(), userId: uid, occurredAt: new Date(`${D1}T10:00:00Z`), localDate: date(D1), bodyArea: "knee", intensity: 4, type: "ache" },
        { id: randomUUID(), userId: uid, occurredAt: new Date(`${D1}T11:00:00Z`), localDate: date(D1), bodyArea: "knee", intensity: 6, type: "ache" },
      ],
    });
    // Two weigh-ins on D1 (local date by Asia/Kolkata): 06:00 IST and 21:00 IST.
    await db.healthMetric.createMany({
      data: [
        { id: randomUUID(), userId: uid, type: "weight", value: 80, unit: "kg", measuredAt: new Date("2026-11-10T06:00:00+05:30") },
        { id: randomUUID(), userId: uid, type: "weight", value: 81, unit: "kg", measuredAt: new Date("2026-11-10T21:00:00+05:30") },
      ],
    });

    // Training: a completed gym session (warm-up excluded from volume) and a completed run.
    const exercise = await db.exercise.create({ data: { userId: uid, name: "Test press", kind: "strength", primaryMuscles: [], secondaryMuscles: [], loadType: "weight" } });
    const gym = await db.trainingSession.create({
      data: { id: randomUUID(), userId: uid, kind: "gym", localDate: date(D1), startedAt: new Date(`${D1}T01:00:00Z`), endedAt: new Date(`${D1}T02:00:00Z`), pausedMs: 600_000, status: "completed" },
    });
    const se = await db.sessionExercise.create({ data: { id: randomUUID(), userId: uid, sessionId: gym.id, exerciseId: exercise.id, order: 0 } });
    await db.exerciseSet.createMany({
      data: [
        { id: randomUUID(), userId: uid, sessionExerciseId: se.id, setIndex: 0, kind: "warmup", reps: 10, weightKg: 20, completedAt: new Date(`${D1}T01:05:00Z`) },
        { id: randomUUID(), userId: uid, sessionExerciseId: se.id, setIndex: 1, kind: "working", reps: 8, weightKg: 60, completedAt: new Date(`${D1}T01:10:00Z`) },
        { id: randomUUID(), userId: uid, sessionExerciseId: se.id, setIndex: 2, kind: "working", reps: 8, weightKg: 60, completedAt: new Date(`${D1}T01:15:00Z`) },
        { id: randomUUID(), userId: uid, sessionExerciseId: se.id, setIndex: 3, kind: "working", reps: 8, weightKg: 60, completedAt: new Date(`${D1}T01:20:00Z`), deletedAt: new Date() },
      ],
    });
    await db.trainingSession.create({
      data: { id: randomUUID(), userId: uid, kind: "run", localDate: date(D1), startedAt: new Date(`${D1}T02:30:00Z`), endedAt: new Date(`${D1}T03:00:00Z`), status: "completed", distanceM: 5000, durationSec: 1800 },
    });
    // An abandoned session must be ignored.
    await db.trainingSession.create({
      data: { id: randomUUID(), userId: uid, kind: "run", localDate: date(D1), startedAt: new Date(`${D1}T04:00:00Z`), endedAt: new Date(`${D1}T04:10:00Z`), status: "abandoned", distanceM: 1000, durationSec: 600 },
    });
  });

  afterAll(async () => {
    await t?.cleanup();
  });

  it("aggregates every source for a day, and leaves a day with no data null", async () => {
    const rows = await analytics.recomputeSummaries(A, { from: D1, to: D3 });
    expect(rows.map((r) => r.date)).toEqual([D1, D2, D3]);
    const d1 = rows[0]!;
    expect(d1).toMatchObject({
      plannedCount: 3, // gym, run, skipped meal (optional upcoming and work are not counted)
      completedCount: 2,
      skippedCount: 1,
      kcal: 1200,
      proteinG: 70,
      carbsG: 20,
      fatG: 10,
      fibreG: 4,
      waterMl: 1250,
      sleepMin: 420,
      steps: 7000, // device beats manual
      trainingMin: 80, // gym 60 - 10 paused + run 30
      trainingVolumeKg: 960, // 2 x 8 x 60, no warm-up, no deleted set
      runDistanceM: 5000,
      runDurationSec: 1800,
      checkInAvg: 3,
      weightKg: 80.5,
      painMax: 6,
    });
    const d2 = rows[1]!;
    expect(d2.plannedCount).toBe(0);
    expect(d2.completedCount).toBe(0);
    for (const k of ["kcal", "proteinG", "carbsG", "fatG", "fibreG", "waterMl", "sleepMin", "steps", "trainingMin", "trainingVolumeKg", "runDistanceM", "runDurationSec", "checkInAvg", "weightKg", "painMax"] as const) {
      expect(d2[k], k).toBeNull();
    }
    // The stored rows match what was returned.
    expect(await t.db.dailySummary.count({ where: { userId: A.userId, localDate: { gte: date(D1), lte: date(D3) } } })).toBe(3);
  });

  it("recompute is idempotent (rows replaced, not duplicated)", async () => {
    await analytics.recomputeSummaries(A, { from: D1, to: D3 });
    expect(await t.db.dailySummary.count({ where: { userId: A.userId, localDate: { gte: date(D1), lte: date(D3) } } })).toBe(3);
  });

  it("getSummaries returns every date, with placeholders for future days", async () => {
    const days = await analytics.getSummaries(A, { from: D1, to: "2099-01-02" }).catch((e) => e);
    expect(days).toBeInstanceOf(errors.InvalidInputError); // beyond 400 days
    const { todayIn } = await import("@/lib/time");
    const { addDays } = await import("@/lib/local-date");
    const tomorrow = addDays(todayIn("Asia/Kolkata"), 1);
    const ok = await analytics.getSummaries(A, { from: D3, to: tomorrow });
    expect(ok[0]?.date).toBe(D3);
    expect(ok[ok.length - 1]).toMatchObject({ date: tomorrow, computed: false, kcal: null, plannedCount: null, computedAt: null });
  });

  it("recomputes only stale days: fresh past days are left alone", async () => {
    await t.db.waterLog.create({ data: { id: randomUUID(), userId: A.userId, amountMl: 250, loggedAt: new Date(`${D1}T10:00:00Z`), localDate: date(D1) } });
    // Fresh rows (computed just now) for a historical day: not recomputed, so the new log is not visible yet.
    const fresh = await analytics.getSummaries(A, { from: D1, to: D1 });
    expect(fresh[0]?.waterMl).toBe(1250);
    // Age the row beyond the staleness window: it is recomputed on read.
    await t.db.dailySummary.updateMany({ where: { userId: A.userId, localDate: date(D1) }, data: { computedAt: new Date(Date.now() - 10 * 60_000) } });
    const stale = await analytics.getSummaries(A, { from: D1, to: D1 });
    expect(stale[0]?.waterMl).toBe(1500);
  });

  it("refresh recomputes the whole range; missing rows are computed on read", async () => {
    await t.db.waterLog.create({ data: { id: randomUUID(), userId: A.userId, amountMl: 100, loggedAt: new Date(`${D1}T11:00:00Z`), localDate: date(D1) } });
    expect((await analytics.getSummaries(A, { from: D1, to: D1 }))[0]?.waterMl).toBe(1500);
    expect((await analytics.getSummaries(A, { from: D1, to: D1, refresh: true }))[0]?.waterMl).toBe(1600);
    await t.db.dailySummary.deleteMany({ where: { userId: A.userId, localDate: date(D2) } });
    const rows = await analytics.getSummaries(A, { from: D1, to: D3 });
    expect(rows[1]).toMatchObject({ date: D2, computed: true, kcal: null });
  });

  it("rejects ranges that are reversed or longer than 400 days", async () => {
    await expect(analytics.recomputeSummaries(A, { from: D3, to: D1 })).rejects.toBeInstanceOf(errors.InvalidInputError);
    await expect(analytics.getSummaries(A, { from: "2025-01-01", to: "2026-11-01" })).rejects.toBeInstanceOf(errors.InvalidInputError);
  });

  it("keeps users isolated", async () => {
    const rows = await analytics.getSummaries(B, { from: D1, to: D3 });
    for (const r of rows) {
      expect(r.kcal).toBeNull();
      expect(r.waterMl).toBeNull();
      expect(r.weightKg).toBeNull();
    }
    await analytics.recomputeSummaries(B, { from: D1, to: D3 });
    expect(await t.db.dailySummary.count({ where: { userId: B.userId, kcal: { not: null } } })).toBe(0);
    expect((await analytics.getSummaries(A, { from: D1, to: D1 }))[0]?.kcal).toBe(1200);
  });

  it("getInsights and getMetricDetail work end to end on the fixture", async () => {
    const data = await analytics.getInsights(A, { range: "custom", from: D1, to: D3, compare: true });
    expect(data.range).toMatchObject({ from: D1, to: D3, days: 3 });
    expect(data.nutrition.protein).toMatchObject({ n: 1, N: 3 });
    expect(data.nutrition.protein.trend).toBe("not enough data");
    expect(data.training.gymSessions).toBe(1);
    expect(data.training.runSessions).toBe(1);
    expect(data.sentence).toContain("protein avg 70 g");
    expect(data.body.weight.latest?.value).toBe(80.5);
    const detail = await analytics.getMetricDetail(A, { metric: "weight", from: D1, to: D3 });
    expect(detail.entries.map((e) => e.value).sort()).toEqual([80, 81]);
    expect(detail.entries.every((e) => e.href === "/me/body")).toBe(true);
    const sleep = await analytics.getMetricDetail(A, { metric: "sleep", from: D1, to: D3 });
    expect(sleep.entries[0]?.value).toBe(7);
    const other = await analytics.getMetricDetail(B, { metric: "weight", from: D1, to: D3 });
    expect(other.entries).toEqual([]);
  });
});
