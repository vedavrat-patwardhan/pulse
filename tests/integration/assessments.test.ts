import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping assessments tests: DATABASE_URL is not set.");

const conditions = { timeOfDay: "morning" as const, surface: "track" };

describe.skipIf(!hasDb)("assessments module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let a: typeof import("@/modules/assessments");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  let planId: string;

  beforeAll(async () => {
    t = await createTestUsers(2);
    a = await import("@/modules/assessments");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    planId = randomUUID();
    await t.db.trainingPlan.create({
      data: { id: planId, userId: A.userId, name: "16-week plan", startDate: new Date("2026-09-07T00:00:00.000Z"), weeks: 16, status: "active" },
    });
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("creates the five checkpoints from the active plan, idempotently", async () => {
    const first = await a.ensureAssessmentSchedule(A);
    expect(first.map((s) => [s.weekNumber, s.dueDate])).toEqual([
      [0, "2026-09-07"],
      [4, "2026-10-05"],
      [8, "2026-11-02"],
      [12, "2026-11-30"],
      [16, "2026-12-28"],
    ]);
    const [again] = await Promise.all([a.ensureAssessmentSchedule(A), a.ensureAssessmentSchedule(A)]);
    expect(again.map((s) => s.id)).toEqual(first.map((s) => s.id));
    expect(await t.db.assessmentSchedule.count({ where: { userId: A.userId } })).toBe(5);
  });

  it("reports checkpoint statuses", async () => {
    const s = await a.getAssessmentSchedule(A);
    expect(s.planName).toBe("16-week plan");
    // Weeks 0 and 4 are long past (overdue), the rest depend on today but are never "done" yet.
    expect(s.items.slice(0, 2).every((i) => i.status === "overdue")).toBe(true);
    expect(s.items.every((i) => i.assessmentId === null)).toBe(true);
  });

  const baselineId = randomUUID();
  it("records an assessment idempotently by id, with linked body readings", async () => {
    const schedule = await a.getAssessmentSchedule(A);
    const week0 = schedule.items[0]!;
    const input = {
      id: baselineId,
      scheduleId: week0.id,
      performedAt: "2026-09-08T07:00:00+05:30",
      conditions,
      results: [
        { test: "six_min_walk_m" as const, value: 520, unit: "m" },
        { test: "incline_pushups" as const, value: 8, unit: "reps", notes: "60 cm bench" },
      ],
      body: { weightKg: 80, waist: { value: 90, unit: "cm" as const } },
    };
    const first = await a.recordAssessment(A, input);
    const second = await a.recordAssessment(A, input);
    expect(second.id).toBe(first.id);
    expect(first).toMatchObject({ weekNumber: 0, localDate: "2026-09-08" });
    expect(first.results.map((r) => r.test)).toEqual(["incline_pushups", "six_min_walk_m"]);
    expect(first.linked).toHaveLength(2);
    expect(await t.db.fitnessAssessment.count({ where: { userId: A.userId } })).toBe(1);
    expect(await t.db.assessmentResult.count({ where: { userId: A.userId } })).toBe(2);
    // Body readings were written once, through the metrics module, with the assessment as source.
    expect(await t.db.healthMetric.count({ where: { userId: A.userId, type: "weight", source: "assessment" } })).toBe(1);
    expect(await t.db.bodyMeasurement.count({ where: { userId: A.userId, site: "waist_navel", source: "assessment" } })).toBe(1);
    const status = await a.getAssessmentSchedule(A);
    expect(status.items[0]).toMatchObject({ status: "done", assessmentId: baselineId, performedOn: "2026-09-08" });
  });

  it("compares baseline, latest and change per test", async () => {
    const schedule = await a.getAssessmentSchedule(A);
    await a.recordAssessment(A, {
      id: randomUUID(),
      scheduleId: schedule.items[1]!.id,
      performedAt: "2026-10-06T07:00:00+05:30",
      conditions,
      results: [{ test: "six_min_walk_m", value: 560, unit: "m" }, { test: "plank_sec", value: 50, unit: "sec" }],
    });
    const cmp = await a.compareAssessments(A);
    expect(cmp.assessments).toBe(2);
    const walk = cmp.tests.find((x) => x.test === "six_min_walk_m")!;
    expect(walk).toMatchObject({ change: 40, changePct: 7.7 });
    expect(walk.series.map((p) => p.label)).toEqual(["Baseline", "Week 4"]);
    expect(walk.baseline?.value).toBe(520);
    expect(walk.latest?.value).toBe(560);
    expect(cmp.tests.find((x) => x.test === "plank_sec")?.change).toBeNull();
  });

  it("updates results (audited, version-checked) and soft-deletes", async () => {
    const [latest] = await a.listAssessments(A);
    expect(latest?.localDate).toBe("2026-10-06");
    const updated = await a.updateAssessment(A, { id: latest!.id, baseVersion: latest!.version, results: [{ test: "six_min_walk_m", value: 570, unit: "m" }] });
    expect(updated.version).toBe(latest!.version + 1);
    expect(updated.results).toHaveLength(1);
    await expect(a.updateAssessment(A, { id: latest!.id, baseVersion: latest!.version, results: [{ test: "plank_sec", value: 40, unit: "sec" }] })).rejects.toBeInstanceOf(errors.ConflictError);
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "fitness_assessment", action: "update" } })).toBe(1);

    await a.deleteAssessment(A, { id: latest!.id });
    expect((await a.listAssessments(A)).map((x) => x.id)).toEqual([baselineId]);
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "fitness_assessment", action: "delete" } })).toBe(1);
    await expect(a.deleteAssessment(A, { id: latest!.id })).rejects.toBeInstanceOf(errors.NotFoundError);
  });

  it("validates input", async () => {
    const base = { id: randomUUID(), performedAt: "2026-10-06T07:00:00+05:30", conditions };
    await expect(a.recordAssessment(A, { ...base, results: [{ test: "plank_sec", value: 5000, unit: "sec" }] })).rejects.toThrow();
    await expect(a.recordAssessment(A, { ...base, results: [] })).rejects.toThrow();
    await expect(a.recordAssessment(A, { ...base, performedAt: "2099-01-01T00:00:00Z", results: [{ test: "plank_sec", value: 30, unit: "sec" }] })).rejects.toBeInstanceOf(errors.InvalidInputError);
  });

  it("allows a standalone baseline without an active plan (one checkpoint, no duplicates)", async () => {
    const [s1] = await Promise.all([a.ensureAssessmentSchedule(B), a.ensureAssessmentSchedule(B)]);
    const s2 = await a.ensureAssessmentSchedule(B);
    expect(s2).toHaveLength(1);
    expect(s2[0]?.id).toBe(s1[0]?.id);
    expect(await t.db.assessmentSchedule.count({ where: { userId: B.userId } })).toBe(1);
    const rec = await a.recordAssessment(B, { id: randomUUID(), performedAt: new Date().toISOString(), conditions, results: [{ test: "plank_sec", value: 30, unit: "sec" }] });
    expect(rec.weekNumber).toBeNull();
  });

  it("keeps users isolated", async () => {
    expect((await a.listAssessments(B)).map((x) => x.id)).not.toContain(baselineId);
    await expect(a.deleteAssessment(B, { id: baselineId })).rejects.toBeInstanceOf(errors.NotFoundError);
    const aSchedule = await a.getAssessmentSchedule(A);
    await expect(
      a.recordAssessment(B, { id: randomUUID(), scheduleId: aSchedule.items[2]!.id, performedAt: new Date().toISOString(), conditions, results: [{ test: "plank_sec", value: 30, unit: "sec" }] }),
    ).rejects.toBeInstanceOf(errors.NotFoundError);
    // B replaying A's assessment id does not return A's data.
    const replay = await a.recordAssessment(B, { id: baselineId, performedAt: new Date().toISOString(), conditions, results: [{ test: "plank_sec", value: 31, unit: "sec" }] }).catch((e) => e);
    expect(replay).toBeInstanceOf(Error);
  });
});
