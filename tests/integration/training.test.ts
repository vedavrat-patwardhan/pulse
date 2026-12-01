import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping training tests: DATABASE_URL is not set.");

// 2026-11-30 is a Monday (Full Body A), 2026-12-01 Tuesday (run), 2026-12-02 Wednesday (Full Body B).
const START = "2026-11-30";

describe.skipIf(!hasDb)("training module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let tr: typeof import("@/modules/training");
  let day: typeof import("@/modules/day");
  let routine: typeof import("@/modules/routine");
  let errors: typeof import("@/lib/errors");
  let uuid: typeof import("uuidv7");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    [tr, day, routine, errors, uuid] = await Promise.all([
      import("@/modules/training"),
      import("@/modules/day"),
      import("@/modules/routine"),
      import("@/lib/errors"),
      import("uuidv7"),
    ]);
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    await routine.createDefaultTemplates(A);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  const activityOn = async (localDate: string, category: string) => {
    const { activities } = await day.getDay(A, localDate);
    const a = activities.find((x) => x.category === category);
    if (!a) throw new Error(`no ${category} activity on ${localDate}`);
    return a;
  };
  const freshActivity = (id: string) => t.db.plannedActivity.findUniqueOrThrow({ where: { id } });

  describe("library", () => {
    it("lists app exercises plus own, filtered", async () => {
      const all = await tr.listExercises(A, {});
      expect(all.length).toBeGreaterThanOrEqual(60);
      const breath = await tr.listExercises(A, { kind: "breathwork" });
      expect(breath.length).toBeGreaterThanOrEqual(6);
      expect(breath.every((e) => e.kind === "breathwork")).toBe(true);
      const found = await tr.listExercises(A, { search: "goblet" });
      expect(found.map((e) => e.name)).toContain("Goblet squat");
      expect((await tr.listExercises(A, { muscle: "glutes" })).length).toBeGreaterThan(3);
    });

    it("custom exercises are private and own-only editable", async () => {
      const mine = await tr.createCustomExercise(A, { name: "Sled push", kind: "strength", loadType: "weight", primaryMuscles: ["Quads"] });
      expect(mine.isCustom).toBe(true);
      expect((await tr.listExercises(A, { search: "sled" })).map((e) => e.id)).toContain(mine.id);
      expect((await tr.listExercises(B, { search: "sled" })).map((e) => e.id)).not.toContain(mine.id);
      await expect(tr.getExercise(B, mine.id)).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(tr.updateCustomExercise(B, { id: mine.id, baseVersion: 1, patch: { name: "x" } })).rejects.toBeInstanceOf(errors.NotFoundError);
      const goblet = (await tr.listExercises(A, { search: "goblet" }))[0]!;
      await expect(tr.updateCustomExercise(A, { id: goblet.id, baseVersion: goblet.version, patch: { name: "x" } })).rejects.toBeInstanceOf(errors.NotFoundError);
      const updated = await tr.updateCustomExercise(A, { id: mine.id, baseVersion: 1, patch: { name: "Sled drag" } });
      expect(updated).toMatchObject({ name: "Sled drag", version: 2 });
      await expect(tr.updateCustomExercise(A, { id: mine.id, baseVersion: 1, patch: { name: "z" } })).rejects.toBeInstanceOf(errors.ConflictError);
      await tr.deleteCustomExercise(A, { id: mine.id, baseVersion: 2 });
      expect((await tr.listExercises(A, { search: "sled" })).map((e) => e.id)).not.toContain(mine.id);
    });
  });

  describe("programme", () => {
    it("rejects a non-Monday start", async () => {
      await expect(tr.createDefaultProgramme(A, { startDate: "2026-12-01" })).rejects.toBeInstanceOf(errors.InvalidInputError);
    });

    it("creates the 16-week programme once, also under concurrent calls", async () => {
      const results = await Promise.all([1, 2, 3].map(() => tr.createDefaultProgramme(A, { startDate: START })));
      expect(results.filter((r) => r.created)).toHaveLength(1);
      expect(new Set(results.map((r) => r.plan.id)).size).toBe(1);
      const again = await tr.createDefaultProgramme(A, { startDate: "2026-12-07" });
      expect(again.created).toBe(false);
      expect(again.plan.startDate).toBe(START);

      const planId = again.plan.id;
      expect(await t.db.trainingPlan.count({ where: { userId: A.userId } })).toBe(1);
      expect(await t.db.trainingPhase.count({ where: { planId } })).toBe(4);
      expect(await t.db.trainingWeek.count({ where: { planId } })).toBe(16);
      expect(await t.db.sessionTemplate.count({ where: { planId } })).toBe(8);
      expect(await t.db.trainingWeekSession.count({ where: { userId: A.userId } })).toBe(16 * 7);
      expect((await tr.getActivePlan(A))?.weekRows.filter((w) => w.isDeload).map((w) => w.weekNumber)).toEqual([4, 8, 12]);
      expect(await tr.getActivePlan(B)).toBeNull();
    }, 60_000);

    it("resolves the scheduled session and week", async () => {
      const mon = await tr.getScheduledSession(A, START);
      expect(mon?.template.name).toBe("Full Body A");
      expect(mon?.template.exercises).toHaveLength(6);
      expect(mon?.weekNumber).toBe(1);
      const tue = await tr.getScheduledSession(A, "2026-12-01");
      expect(tue?.template.kind).toBe("run");
      expect(tue?.summary).toContain("6 x (1:00 run / 2:00 walk)");
      const deload = await tr.getScheduledSession(A, "2026-12-21"); // Monday of week 4
      expect(deload).toMatchObject({ weekNumber: 4, isDeload: true });
      expect(deload?.prescription).toMatchObject({ volumeFactor: 0.7 });
      expect(await tr.getScheduledSession(A, "2026-11-29")).toBeNull();
      expect(await tr.getScheduledSession(B, START)).toBeNull();

      const week = await tr.getProgrammeWeek(A, 2);
      expect(week.days.map((d) => d.dayOfWeek)).toEqual([1, 2, 3, 4, 5, 6, 0]);
      expect(week.days[0]?.localDate).toBe("2026-12-07");
      expect(week.phase?.name).toBe("Foundation");
      await expect(tr.getProgrammeWeek(B, 1)).rejects.toBeInstanceOf(errors.NotFoundError);
    });
  });

  describe("gym session", () => {
    let id: string;
    let activityId: string;
    let setIds: string[] = [];

    it("starts idempotently by id and links + starts the activity", async () => {
      id = uuid.uuidv7();
      const activity = await activityOn(START, "gym");
      activityId = activity.id;
      const first = await tr.startSessionForActivity(A, { activityId, sessionId: id });
      expect(first).toMatchObject({ id, kind: "gym", status: "in_progress", created: true });
      const second = await tr.startSessionForActivity(A, { activityId, sessionId: uuid.uuidv7() });
      expect(second).toMatchObject({ id, created: false }); // the activity already has an open session
      const same = await tr.startSession(A, { id, localDate: START, kind: "gym" });
      expect(same).toMatchObject({ id, created: false });
      expect(await t.db.trainingSession.count({ where: { userId: A.userId } })).toBe(1);

      const a = await freshActivity(activityId);
      expect(a.status).toBe("in_progress");
      expect(a.trainingSessionId).toBe(id);

      const view = await tr.getSession(A, id);
      expect(view.templateName).toBe("Full Body A");
      expect(view.weekNumber).toBe(1);
      expect(view.exercises).toHaveLength(6);
      expect(view.exercises[0]?.target).toMatchObject({ sets: 3, restSec: 90 });
      expect(view.activity?.id).toBe(activityId);
    });

    it("logs sets idempotently with increasing indexes", async () => {
      const view = await tr.getSession(A, id);
      const se = view.exercises[0]!;
      const s1 = uuid.uuidv7();
      const r1 = await tr.logSet(A, { id: s1, sessionExerciseId: se.id, weightKg: 20, reps: 10, rpe: 7 });
      const r1b = await tr.logSet(A, { id: s1, sessionExerciseId: se.id, weightKg: 99, reps: 99 });
      expect(r1b.set.id).toBe(s1);
      expect(r1b.set.weightKg).toBe(20);
      const s2 = uuid.uuidv7();
      const r2 = await tr.logSet(A, { id: s2, sessionExerciseId: se.id, weightKg: 20, reps: 12, rpe: 8 });
      expect(r1.set.setIndex).toBe(0);
      expect(r2.set.setIndex).toBe(1);
      setIds = [s1, s2];
      expect(await t.db.exerciseSet.count({ where: { sessionExerciseId: se.id } })).toBe(2);

      const deleted = await tr.updateSet(A, { id: s2, baseVersion: 1, patch: { reps: 11 } });
      expect(deleted.reps).toBe(11);
      await expect(tr.updateSet(A, { id: s2, baseVersion: 1, patch: { reps: 12 } })).rejects.toBeInstanceOf(errors.ConflictError);
      await expect(tr.logSet(A, { id: uuid.uuidv7(), sessionExerciseId: se.id })).rejects.toThrow();
    });

    it("pauses and resumes, syncing the activity", async () => {
      const v = await tr.getSession(A, id);
      await tr.pauseSession(A, { id, baseVersion: v.version });
      const paused = await tr.getSession(A, id);
      expect(paused.pausedAt).not.toBeNull();
      expect((await freshActivity(activityId)).status).toBe("paused");
      await expect(tr.pauseSession(A, { id, baseVersion: paused.version })).rejects.toBeInstanceOf(errors.InvalidTransitionError);
      await tr.resumeSession(A, { id, baseVersion: paused.version });
      const resumed = await tr.getSession(A, id);
      expect(resumed.pausedAt).toBeNull();
      expect((await freshActivity(activityId)).status).toBe("in_progress");
    });

    it("substitutes only before sets are logged, and adds exercises", async () => {
      const v = await tr.getSession(A, id);
      const logged = v.exercises[0]!;
      const untouched = v.exercises[1]!;
      const alt = (await tr.listExercises(A, { search: "bodyweight squat" }))[0]!;
      await expect(tr.substituteExercise(A, { sessionExerciseId: logged.id, baseVersion: logged.version, newExerciseId: alt.id })).rejects.toBeInstanceOf(errors.InvalidInputError);
      await tr.substituteExercise(A, { sessionExerciseId: untouched.id, baseVersion: untouched.version, newExerciseId: alt.id });
      const after = await tr.getSession(A, id);
      expect(after.exercises[1]).toMatchObject({ exerciseId: alt.id, substitutedFrom: { id: untouched.exerciseId } });

      const extra = uuid.uuidv7();
      await tr.addExerciseToSession(A, { id: extra, sessionId: id, exerciseId: alt.id });
      await tr.addExerciseToSession(A, { id: extra, sessionId: id, exerciseId: alt.id });
      expect((await tr.getSession(A, id)).exercises).toHaveLength(7);
    });

    it("finishes: records PRs and completes the linked activity", async () => {
      const v = await tr.getSession(A, id);
      const summary = await tr.finishSession(A, { id, baseVersion: v.version, rpe: 7, notes: "Felt good" });
      expect(summary).toMatchObject({ kind: "gym", rpe: 7, setCount: 2, exerciseCount: 1, activitySynced: true });
      expect(summary.volumeKg).toBe(20 * 10 + 20 * 11);
      expect(summary.prs).toEqual([]); // first time: baselines, not celebrations
      const records = await t.db.personalRecord.findMany({ where: { userId: A.userId } });
      expect(records.map((r) => r.type).sort()).toEqual(["est_1rm", "max_reps", "max_weight"]);
      expect(records.some((r) => r.type === "max_weight" && r.value === 20)).toBe(true);

      const a = await freshActivity(activityId);
      expect(a.status).toBe("completed");
      expect(a.actualEndAt).not.toBeNull();
      expect(a.actualDurationMin).not.toBeNull();

      const again = await tr.finishSession(A, { id, baseVersion: v.version });
      expect(again.sessionId).toBe(id); // idempotent retry
      await expect(tr.logSet(A, { id: uuid.uuidv7(), sessionExerciseId: v.exercises[0]!.id, reps: 5, weightKg: 20 })).rejects.toBeInstanceOf(errors.InvalidInputError);
      expect(setIds).toHaveLength(2);
    });

    it("a heavier second session beats the record and shows previous performance", async () => {
      const tpl = (await tr.getScheduledSession(A, START))!.template;
      const id2 = uuid.uuidv7();
      await tr.startSession(A, { id: id2, localDate: "2026-12-02", kind: "gym", sessionTemplateId: tpl.id });
      const v = await tr.getSession(A, id2);
      const first = v.exercises[0]!;
      expect(first.previous?.sets.map((s) => s.reps)).toEqual([10, 11]);
      expect(first.records.some((r) => r.type === "max_weight")).toBe(true);
      const hit = await tr.logSet(A, { id: uuid.uuidv7(), sessionExerciseId: first.id, weightKg: 25, reps: 8 });
      expect(hit.prs.map((p) => p.type)).toContain("max_weight");
      const summary = await tr.finishSession(A, { id: id2, baseVersion: v.version });
      expect(summary.prs.some((p) => p.type === "max_weight" && p.value === 25)).toBe(true);
      const prs = await tr.listPersonalRecords(A, { exerciseId: first.exerciseId });
      expect(prs.find((p) => p.type === "max_weight")?.value).toBe(25);
      const history = await tr.listHistory(A, { kind: "gym" });
      expect(history.items.length).toBe(2);
    });
  });

  describe("run session", () => {
    it("runs and finishes with pace derived, completing the activity", async () => {
      const tue = (await tr.getScheduledSession(A, "2026-12-01"))!;
      const activity = await activityOn("2026-12-01", "run");
      const id = uuid.uuidv7();
      const ref = await tr.startSessionForActivity(A, { activityId: activity.id, sessionId: id });
      expect(ref.kind).toBe("run");
      const v = await tr.getSession(A, id);
      expect(v.templateId).toBe(tue.template.id);
      expect(v.prescription).toMatchObject({ repeat: 6 });
      const summary = await tr.finishSession(A, {
        id,
        baseVersion: v.version,
        rpe: 5,
        run: { environment: "treadmill", runType: "run_walk", distanceM: 3000, durationSec: 1800, avgHr: 140, surface: "treadmill" },
        intervals: [
          { type: "warmup", plannedSec: 300, actualSec: 300 },
          { type: "run", plannedSec: 60, actualSec: 58 },
        ],
      });
      expect(summary.run?.pace).toEqual({ secPerKm: 600, kmh: 6 });
      expect((await freshActivity(activity.id)).status).toBe("completed");
      expect(await t.db.runInterval.count({ where: { sessionId: id } })).toBe(2);
    });
  });

  describe("template editing", () => {
    it("edits own template exercises with version checks", async () => {
      const mon = (await tr.getScheduledSession(A, START))!;
      const tpl = mon.template;
      const first = tpl.exercises[0]!;
      const edited = await tr.updateSessionTemplateExercise(A, { templateId: tpl.id, baseVersion: tpl.version, rowId: first.rowId, patch: { targetSets: 4 } });
      expect(edited.version).toBe(tpl.version + 1);
      expect(edited.exercises[0]?.targetSets).toBe(4);
      await expect(
        tr.updateSessionTemplateExercise(A, { templateId: tpl.id, baseVersion: tpl.version, rowId: first.rowId, patch: { targetSets: 2 } }),
      ).rejects.toBeInstanceOf(errors.ConflictError);
      const order = edited.exercises.map((e) => e.rowId).reverse();
      const reordered = await tr.reorderSessionTemplateExercises(A, { templateId: tpl.id, baseVersion: edited.version, orderedIds: order });
      expect(reordered.exercises.map((e) => e.rowId)).toEqual(order);
      const removed = await tr.removeSessionTemplateExercise(A, { templateId: tpl.id, baseVersion: reordered.version, rowId: first.rowId });
      expect(removed.exercises).toHaveLength(5);
      const lib = (await tr.listExercises(A, { search: "goblet" }))[0]!;
      const added = await tr.addSessionTemplateExercise(A, { templateId: tpl.id, baseVersion: removed.version, exerciseId: lib.id });
      expect(added.exercises).toHaveLength(6);
      expect(added.exercises.at(-1)?.exerciseId).toBe(lib.id);
      await expect(tr.updateSessionTemplateExercise(B, { templateId: tpl.id, baseVersion: added.version, rowId: first.rowId, patch: { targetSets: 3 } })).rejects.toBeInstanceOf(errors.NotFoundError);
    });
  });

  describe("isolation", () => {
    it("another user can't read or touch someone else's session", async () => {
      const mine = (await tr.listHistory(A, { kind: "gym" })).items[0]!;
      await expect(tr.getSession(B, mine.id)).rejects.toBeInstanceOf(errors.NotFoundError);
      const view = await tr.getSession(A, mine.id);
      await expect(tr.logSet(B, { id: uuid.uuidv7(), sessionExerciseId: view.exercises[0]!.id, reps: 5 })).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(tr.finishSession(B, { id: mine.id, baseVersion: 1 })).rejects.toBeInstanceOf(errors.NotFoundError);
      expect((await tr.listHistory(B, {})).items).toEqual([]);
      expect(await tr.listPersonalRecords(B, {})).toEqual([]);
      await expect(tr.startSession(B, { id: uuid.uuidv7(), localDate: START, kind: "gym", sessionTemplateId: view.templateId })).rejects.toBeInstanceOf(errors.NotFoundError);
    });
  });
});
