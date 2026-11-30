import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping reports tests: DATABASE_URL is not set.");

// The fixture week (Mon 2026-11-02 .. Sun 2026-11-08) and the week before it.
const WEEK = "2026-11-02";
const PREV = "2026-10-26";
const date = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe.skipIf(!hasDb)("reports", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let reports: typeof import("@/modules/reports");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    reports = await import("@/modules/reports");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    const { db } = t;
    const uid = A.userId;
    await db.userSettings.update({ where: { userId: uid }, data: { proteinMinG: 130, proteinMaxG: 145 } });

    const meal = async (d: string, proteinG: number) => {
      const m = await db.meal.create({ data: { id: randomUUID(), userId: uid, localDate: date(d), type: "lunch", loggedAt: new Date(`${d}T07:00:00Z`) } });
      await db.mealEntry.create({
        data: { id: randomUUID(), userId: uid, mealId: m.id, customName: "x", quantity: 1, unit: "serving", kcal: 600, proteinG, carbsG: 50, fatG: 20, loggedAt: new Date(`${d}T07:00:00Z`) },
      });
    };
    // This week: in band on 4 of 5 days. Last week: 2 of 5.
    for (const [d, p] of [["2026-11-02", 135], ["2026-11-03", 140], ["2026-11-04", 100], ["2026-11-05", 131], ["2026-11-06", 132]] as const) await meal(d, p);
    for (const [d, p] of [["2026-10-26", 100], ["2026-10-27", 135], ["2026-10-28", 90], ["2026-10-29", 110], ["2026-10-30", 139]] as const) await meal(d, p);

    // Workouts: 3 planned gym sessions each week; 3 done this week, 1 done last week.
    const exercise = await db.exercise.create({ data: { userId: uid, name: "Test bench", kind: "strength", primaryMuscles: [], secondaryMuscles: [], loadType: "weight" } });
    const plan = async (d: string, status: "completed" | "skipped", weightKg: number | null) => {
      const p = await db.dailyPlan.create({ data: { id: randomUUID(), userId: uid, localDate: date(d) } });
      await db.plannedActivity.create({
        data: { id: randomUUID(), userId: uid, dailyPlanId: p.id, title: "Gym", category: "gym", status, plannedStartMinute: 360, plannedEndMinute: 420 },
      });
      if (weightKg === null) return;
      const s = await db.trainingSession.create({
        data: { id: randomUUID(), userId: uid, kind: "gym", localDate: date(d), startedAt: new Date(`${d}T01:00:00Z`), endedAt: new Date(`${d}T02:00:00Z`), status: "completed" },
      });
      const se = await db.sessionExercise.create({ data: { id: randomUUID(), userId: uid, sessionId: s.id, exerciseId: exercise.id, order: 0 } });
      await db.exerciseSet.create({
        data: { id: randomUUID(), userId: uid, sessionExerciseId: se.id, setIndex: 0, kind: "working", reps: 8, weightKg, completedAt: new Date(`${d}T01:30:00Z`) },
      });
    };
    await plan("2026-11-02", "completed", 60);
    await plan("2026-11-04", "completed", 62.5);
    await plan("2026-11-06", "completed", 65);
    await plan("2026-10-26", "completed", 60);
    await plan("2026-10-28", "skipped", null);
    await plan("2026-10-30", "skipped", null);

    // Waist: one reading last month, one this month.
    await db.bodyMeasurement.createMany({
      data: [
        { id: randomUUID(), userId: uid, site: "waist_navel", valueCm: 90, enteredValue: 90, enteredUnit: "cm", measuredAt: new Date("2026-10-20T05:00:00Z") },
        { id: randomUUID(), userId: uid, site: "waist_navel", valueCm: 88.5, enteredValue: 88.5, enteredUnit: "cm", measuredAt: new Date("2026-11-05T05:00:00Z") },
      ],
    });
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("builds the weekly report for the fixture week", async () => {
    const r = await reports.getWeeklyReport(A, { weekStart: WEEK });
    expect(r).toMatchObject({ kind: "week", key: WEEK, from: WEEK, to: "2026-11-08", previous: { from: PREV, to: "2026-11-01" } });
    expect(r.stats.protein.inBand).toEqual({ met: 4, of: 5 });
    expect(r.previousStats?.protein.inBand).toEqual({ met: 2, of: 5 });
    expect(r.stats.workouts).toEqual({ planned: 3, completed: 3 });
    expect(r.previousStats?.workouts).toEqual({ planned: 3, completed: 1 });
    expect(r.stats.gymSessions).toBe(3);
    const improving = r.statements.improving.map((s) => s.text);
    expect(improving).toContain("Protein target met 4 of 5 days, up from 2.");
    expect(improving).toContain("Completed 3 of 3 planned workouts (last week: 1 of 3).");
    expect(improving).toContain("Test bench: best est. 1RM 82.3 kg, up from 76 kg.");
    // No data for sleep or weight: nothing invented.
    expect(r.stats.sleep.avgMin).toBeNull();
    expect(r.statements.needsAttention.map((s) => s.id)).not.toContain("sleep");
  });

  it("builds the monthly report with measurement changes", async () => {
    const r = await reports.getMonthlyReport(A, { month: "2026-11" });
    expect(r).toMatchObject({ kind: "month", key: "2026-11", from: "2026-11-01", to: "2026-11-30", previous: { from: "2026-10-01" } });
    expect(r.measurementChanges).toEqual([{ label: "Waist (navel)", currentCm: 88.5, deltaCm: -1.5 }]);
    expect(r.statements.overview.map((s) => s.text)).toContain("Waist (navel): 88.5 cm, 1.5 cm less than at the end of last month.");
  });

  it("is isolated per user and says there is not enough data", async () => {
    const r = await reports.getWeeklyReport(B, { weekStart: WEEK });
    expect(r.stats.protein).toMatchObject({ avgG: null, days: 0, inBand: null });
    expect(r.stats.workouts).toEqual({ planned: 0, completed: 0 });
    expect(r.stats.lifts).toEqual([]);
    expect(r.statements.improving).toEqual([]);
    expect(r.statements.notEnoughData.map((s) => s.id)).toContain("adherence");
    expect(r.measurementChanges).toEqual([]);
  });

  it("validates the period", async () => {
    await expect(reports.getWeeklyReport(A, { weekStart: "2026-11-03" })).rejects.toThrow(); // not a Monday
    await expect(reports.getWeeklyReport(A, { weekStart: "2099-01-05" })).rejects.toBeInstanceOf(errors.NotFoundError); // future
    await expect(reports.getMonthlyReport(A, { month: "2099-01" })).rejects.toBeInstanceOf(errors.NotFoundError);
  });
});
