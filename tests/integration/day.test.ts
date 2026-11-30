import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

// `server-only` throws outside the Next server bundle; neutralise it for Node tests.
vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping day tests: DATABASE_URL is not set.");

// 2026-11-30 and 2026-12-07 are Mondays (Gym day), 12-08 a Tuesday (Run day), 12-05 a Saturday.
describe.skipIf(!hasDb)("day module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let day: typeof import("@/modules/day");
  let routine: typeof import("@/modules/routine");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  const find = async (ctx: typeof A, localDate: string, title: string) => {
    const { activities } = await day.getDay(ctx, localDate);
    const a = activities.find((x) => x.title === title);
    if (!a) throw new Error(`no activity "${title}" on ${localDate}`);
    return a;
  };
  const fresh = (id: string) => t.db.plannedActivity.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    t = await createTestUsers(2);
    day = await import("@/modules/day");
    routine = await import("@/modules/routine");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    await routine.createDefaultTemplates(A);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  describe("daily plans", () => {
    it("resolves the template by weekday", async () => {
      const mon = await day.getOrCreateDailyPlan(A, "2026-11-30");
      expect(mon.created).toBe(true);
      expect(mon.template?.name).toBe("Gym day");
      const sat = await day.getOrCreateDailyPlan(A, "2026-12-05");
      expect(sat.template?.name).toBe("Yoga & recovery day");
      const monDay = await day.getDay(A, "2026-11-30");
      expect(monDay.activities.some((a) => a.category === "gym")).toBe(true);
      const starts = monDay.activities.map((a) => a.plannedStartMinute);
      expect(starts).toEqual([...starts].sort((x, y) => x - y));
    });

    it("is idempotent, also under concurrent calls", async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => day.getOrCreateDailyPlan(A, "2026-12-02")));
      expect(new Set(results.map((r) => r.plan.id)).size).toBe(1);
      expect(results.filter((r) => r.created)).toHaveLength(1);
      const plans = await t.db.dailyPlan.findMany({ where: { userId: A.userId, localDate: new Date("2026-12-02T00:00:00Z") } });
      expect(plans).toHaveLength(1);
      const gym = (await routine.listTemplates(A)).find((x) => x.name === "Gym day")!;
      const activities = await t.db.plannedActivity.count({ where: { dailyPlanId: plans[0].id } });
      expect(activities).toBe(gym.items.length);
      await day.getOrCreateDailyPlan(A, "2026-12-02");
      expect(await t.db.plannedActivity.count({ where: { dailyPlanId: plans[0].id } })).toBe(activities);
    });

    it("creates an empty plan with a null template when none matches", async () => {
      const r = await day.getOrCreateDailyPlan(B, "2026-12-01");
      expect(r.template).toBeNull();
      expect(r.plan.sourceTemplateId).toBeNull();
      expect((await day.getDay(B, "2026-12-01")).activities).toEqual([]);
    });

    it("getDay returns a summary and no drift for another day", async () => {
      const { todayIn } = await import("@/lib/time");
      const { addDays } = await import("@/lib/local-date");
      const other = addDays(todayIn(A.tz), 3);
      const d = await day.getDay(A, other);
      expect(d.summary.total).toBe(d.activities.length);
      expect(d.summary.completed).toBe(0);
      expect(d.isToday).toBe(false);
      expect(d.drift).toBe(0);
    });
  });

  describe("activity lifecycle", () => {
    it("start -> pause -> resume -> complete tracks duration without paused time", async () => {
      const a = await find(A, "2026-11-30", "Breakfast");
      const started = await day.startActivity(A, { id: a.id, baseVersion: a.version });
      expect(started.status).toBe("in_progress");
      // Backdate the start by 30 minutes so the derived duration is deterministic.
      await t.db.plannedActivity.update({
        where: { id: a.id },
        data: { actualStartAt: new Date(Date.now() - 30 * 60_000) },
      });
      const paused = await day.pauseActivity(A, { id: a.id, baseVersion: started.version });
      expect(paused.status).toBe("paused");
      const resumed = await day.resumeActivity(A, { id: a.id, baseVersion: paused.version });
      expect(resumed.status).toBe("in_progress");
      const done = await day.completeActivity(A, { id: a.id, baseVersion: resumed.version });
      expect(done.status).toBe("completed");
      expect(done.actualDurationMin).toBeGreaterThanOrEqual(29);
      expect(done.actualDurationMin).toBeLessThanOrEqual(31);
      expect(done.version).toBe(a.version + 4);

      const events = await t.db.activityEvent.findMany({ where: { activityId: a.id }, orderBy: { at: "asc" } });
      expect(events.map((e) => e.type)).toEqual(["started", "paused", "resumed", "completed"]);
    });

    it("honours a client `at` for the actual times and rejects out-of-range values", async () => {
      const a = await find(A, "2026-11-30", "Wind-down");
      const startAt = new Date(Date.now() - 60 * 60_000).toISOString();
      const endAt = new Date(Date.now() - 30 * 60_000).toISOString();
      const started = await day.startActivity(A, { id: a.id, baseVersion: a.version, at: startAt });
      expect(started.actualStartAt?.toISOString()).toBe(startAt);
      const done = await day.completeActivity(A, { id: a.id, baseVersion: started.version, at: endAt });
      expect(done.actualEndAt?.toISOString()).toBe(endAt);
      expect(done.actualDurationMin).toBe(30);
      const events = await t.db.activityEvent.findMany({ where: { activityId: a.id }, orderBy: { at: "asc" } });
      expect(events.map((e) => e.at.toISOString())).toEqual([startAt, endAt]);

      const b = await find(A, "2026-11-30", "Evening check-in");
      const tooOld = new Date(Date.now() - 49 * 3_600_000).toISOString();
      const future = new Date(Date.now() + 10 * 60_000).toISOString();
      await expect(day.startActivity(A, { id: b.id, baseVersion: b.version, at: tooOld })).rejects.toBeInstanceOf(
        errors.InvalidInputError,
      );
      await expect(day.startActivity(A, { id: b.id, baseVersion: b.version, at: future })).rejects.toBeInstanceOf(
        errors.InvalidInputError,
      );
    });

    it("rejects stale versions and illegal transitions", async () => {
      const a = await find(A, "2026-11-30", "Lunch");
      const started = await day.startActivity(A, { id: a.id, baseVersion: a.version });
      await expect(day.startActivity(A, { id: a.id, baseVersion: a.version })).rejects.toBeInstanceOf(
        errors.ConflictError,
      );
      await expect(day.startActivity(A, { id: a.id, baseVersion: started.version })).rejects.toBeInstanceOf(
        errors.InvalidTransitionError,
      );
    });

    it("completeNow sets the actual window from the duration; skip and reopen round-trip", async () => {
      const a = await find(A, "2026-11-30", "Dinner");
      const done = await day.completeNow(A, { id: a.id, baseVersion: a.version, durationMin: 20 });
      expect(done).toMatchObject({ status: "completed", actualDurationMin: 20 });
      const reopened = await day.reopenActivity(A, { id: a.id, baseVersion: done.version });
      expect(reopened).toMatchObject({ status: "upcoming", actualStartAt: null, actualEndAt: null });
      const skipped = await day.skipActivity(A, { id: a.id, baseVersion: reopened.version, reason: "not hungry" });
      expect(skipped.status).toBe("skipped");
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entityId: a.id, action: "update" } })).toBe(1);
    });

    it("correctActivityTimes validates, overrides duration and audits", async () => {
      const a = await find(A, "2026-11-30", "Short walk");
      const done = await day.completeNow(A, { id: a.id, baseVersion: a.version, durationMin: 10 });
      const start = new Date("2026-11-30T12:00:00Z");
      const end = new Date("2026-11-30T12:40:00Z");
      await expect(
        day.correctActivityTimes(A, { id: a.id, baseVersion: done.version, actualStartAt: end, actualEndAt: start }),
      ).rejects.toBeInstanceOf(errors.InvalidInputError);

      const fixed = await day.correctActivityTimes(A, {
        id: a.id,
        baseVersion: done.version,
        actualStartAt: start,
        actualEndAt: end,
      });
      expect(fixed).toMatchObject({ actualDurationMin: 40, durationOverridden: false });
      const overridden = await day.correctActivityTimes(A, { id: a.id, baseVersion: fixed.version, durationMin: 35 });
      expect(overridden).toMatchObject({ actualDurationMin: 35, durationOverridden: true });
      const events = await t.db.activityEvent.findMany({ where: { activityId: a.id, type: "time_corrected" } });
      expect(events).toHaveLength(2);
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entityId: a.id } })).toBe(2);
    });

    it("rescheduleActivity records from/to and bumps rescheduledCount", async () => {
      const a = await find(A, "2026-11-30", "Snack");
      const moved = await day.rescheduleActivity(A, {
        id: a.id,
        baseVersion: a.version,
        startMinute: 990,
        endMinute: 1005,
        reason: "overran",
      });
      expect(moved).toMatchObject({ plannedStartMinute: 990, plannedEndMinute: 1005, rescheduledCount: 1 });
      const ev = await t.db.activityEvent.findFirstOrThrow({ where: { activityId: a.id, type: "rescheduled" } });
      expect(ev).toMatchObject({ fromStartMinute: 960, toStartMinute: 990, reason: "overran" });
    });

    it("add, update and soft-delete (with audit)", async () => {
      const added = await day.addActivity(A, {
        localDate: "2026-11-30",
        title: "Stretch",
        category: "mobility",
        startMinute: 1000,
        endMinute: 1010,
      });
      const updated = await day.updateActivity(A, {
        id: added.id,
        baseVersion: added.version,
        patch: { notes: "felt tight" },
      });
      expect(updated).toMatchObject({ notes: "felt tight", version: added.version + 1 });
      expect(await t.db.activityEvent.count({ where: { activityId: added.id, type: "note" } })).toBe(1);
      await day.deleteActivity(A, { id: added.id, baseVersion: updated.version });
      expect((await day.getDay(A, "2026-11-30")).activities.some((x) => x.id === added.id)).toBe(false);
      expect((await fresh(added.id)).deletedAt).not.toBeNull();
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entityId: added.id, action: "delete" } })).toBe(1);
    });
  });

  describe("schedule shift", () => {
    const DATE = "2026-12-07";

    it("preview -> apply -> undo restores the original times", async () => {
      await day.getOrCreateDailyPlan(A, DATE);
      const preview = await day.previewShift(A, { localDate: DATE, anchorMinute: 370, deltaMin: 20 });
      expect(preview.moves.length).toBeGreaterThan(0);
      expect(preview.moves.every((m) => m.title.length > 0)).toBe(true);
      expect(preview.locked.length).toBeGreaterThan(0);

      const before = await t.db.plannedActivity.findMany({ where: { userId: A.userId, dailyPlan: { localDate: new Date(`${DATE}T00:00:00Z`) } } });
      const { batchId } = await day.applyShift(A, {
        localDate: DATE,
        reason: "late_wake",
        moves: preview.moves.map((m) => ({ id: m.id, baseVersion: m.baseVersion, toStart: m.toStart, toEnd: m.toEnd })),
      });
      const events = await t.db.activityEvent.findMany({ where: { batchId } });
      expect(events).toHaveLength(preview.moves.length);
      expect(events.every((e) => e.type === "rescheduled" && e.reason === "late_wake")).toBe(true);
      const gym = preview.moves.find((m) => m.category === "gym")!;
      expect(await fresh(gym.id)).toMatchObject({ plannedStartMinute: gym.toStart, rescheduledCount: 1 });

      const undone = await day.undoShift(A, { batchId });
      expect(undone.restored).toBe(preview.moves.length);
      const after = await t.db.plannedActivity.findMany({ where: { id: { in: before.map((b) => b.id) } } });
      for (const b of before) {
        const a = after.find((x) => x.id === b.id)!;
        expect([a.plannedStartMinute, a.plannedEndMinute, a.rescheduledCount]).toEqual([
          b.plannedStartMinute,
          b.plannedEndMinute,
          b.rescheduledCount,
        ]);
      }
      // A batch can only be undone once: the activities moved on.
      await expect(day.undoShift(A, { batchId })).rejects.toBeInstanceOf(errors.ConflictError);
    });

    it("undo refuses when an activity changed after the batch; apply is all-or-nothing", async () => {
      const preview = await day.previewShift(A, { localDate: DATE, anchorMinute: 370, deltaMin: 10 });
      const moves = preview.moves.map((m) => ({ id: m.id, baseVersion: m.baseVersion, toStart: m.toStart, toEnd: m.toEnd }));

      // One stale version => nothing is applied.
      const broken = moves.map((m, i) => (i === moves.length - 1 ? { ...m, baseVersion: m.baseVersion + 5 } : m));
      await expect(day.applyShift(A, { localDate: DATE, moves: broken })).rejects.toBeInstanceOf(errors.ConflictError);
      const first = await fresh(moves[0].id);
      expect(first.plannedStartMinute).toBe(preview.moves[0].fromStart);

      const { batchId } = await day.applyShift(A, { localDate: DATE, moves });
      const touched = await fresh(moves[0].id);
      await day.updateActivity(A, { id: touched.id, baseVersion: touched.version, patch: { notes: "edited later" } });
      await expect(day.undoShift(A, { batchId })).rejects.toBeInstanceOf(errors.ConflictError);
    });

    it("refuses to move locked (fixed) activities", async () => {
      const work = (await day.getDay(A, DATE)).activities.find((a) => a.category === "work")!;
      await expect(
        day.applyShift(A, {
          localDate: DATE,
          moves: [{ id: work.id, baseVersion: work.version, toStart: work.plannedStartMinute + 30, toEnd: work.plannedEndMinute + 30 }],
        }),
      ).rejects.toBeInstanceOf(errors.InvalidInputError);
    });
  });

  describe("applyTemplateToDay", () => {
    it("keeps started/completed/skipped activities and replaces the rest", async () => {
      const DATE = "2026-12-08"; // Tuesday: Run day
      const wake = await find(A, DATE, "Wake up");
      const done = await day.completeNow(A, { id: wake.id, baseVersion: wake.version, durationMin: 5 });
      const mob = await find(A, DATE, "Yoga & mobility");
      const started = await day.startActivity(A, { id: mob.id, baseVersion: mob.version });
      const lunch = await find(A, DATE, "Lunch");
      const skipped = await day.skipActivity(A, { id: lunch.id, baseVersion: lunch.version });

      const gym = (await routine.listTemplates(A)).find((x) => x.name === "Gym day")!;
      const before = (await day.getDay(A, DATE)).activities.length;
      const r = await day.applyTemplateToDay(A, { localDate: DATE, templateId: gym.id });
      expect(r.kept).toBe(3);
      expect(r.removed).toBe(before - 3);

      const { activities, plan } = await day.getDay(A, DATE);
      expect(plan.sourceTemplateId).toBe(gym.id);
      expect((await fresh(done.id)).status).toBe("completed");
      expect((await fresh(started.id)).status).toBe("in_progress");
      expect((await fresh(skipped.id)).status).toBe("skipped");
      expect(activities.some((a) => a.category === "gym")).toBe(true);
      expect(activities.some((a) => a.category === "run")).toBe(false);
      expect(activities.filter((a) => a.title === "Wake up")).toHaveLength(1); // not duplicated
      expect(activities.filter((a) => a.title === "Lunch")).toHaveLength(1);

      await expect(
        day.applyTemplateToDay(A, { localDate: DATE, templateId: crypto.randomUUID() }),
      ).rejects.toBeInstanceOf(errors.NotFoundError);
    });
  });

  describe("getWeek", () => {
    it("never creates plans, previews unplanned days and shows real activities for planned ones", async () => {
      const WEEK = "2026-12-14"; // Monday
      const count = () =>
        t.db.dailyPlan.count({
          where: { userId: A.userId, localDate: { gte: new Date("2026-12-14T00:00:00Z"), lte: new Date("2026-12-20T00:00:00Z") } },
        });
      expect(await count()).toBe(0);
      const week = await day.getWeek(A, WEEK);
      expect(week).toHaveLength(7);
      expect(await count()).toBe(0);
      expect(week.map((d) => d.localDate)[6]).toBe("2026-12-20");
      expect(week[0]).toMatchObject({ plan: null, resolvedTemplateName: "Gym day" });
      expect(week[0].activities.every((a) => a.preview)).toBe(true);
      expect(week[6].resolvedTemplateName).toBe("Rest day");

      await day.getOrCreateDailyPlan(A, "2026-12-15");
      const again = await day.getWeek(A, WEEK);
      expect(again[1].plan).not.toBeNull();
      expect(again[1].activities.every((a) => !a.preview && a.version !== null)).toBe(true);
      expect(again[1].resolvedTemplateName).toBe("Run day");
      expect(await count()).toBe(1);
    });
  });

  describe("isolation", () => {
    it("user B cannot act on or see user A's activities and templates", async () => {
      const a = await find(A, "2026-11-30", "Wake up");
      const ref = { id: a.id, baseVersion: a.version };
      for (const fn of [
        day.startActivity,
        day.pauseActivity,
        day.resumeActivity,
        day.completeActivity,
        day.reopenActivity,
        day.completeNow,
        day.skipActivity,
        day.deleteActivity,
      ]) {
        await expect(fn(B, ref)).rejects.toBeInstanceOf(errors.NotFoundError);
      }
      await expect(
        day.rescheduleActivity(B, { ...ref, startMinute: 10, endMinute: 20 }),
      ).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(
        day.correctActivityTimes(B, { ...ref, durationMin: 5 }),
      ).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(
        day.updateActivity(B, { ...ref, patch: { title: "hijack" } }),
      ).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(
        day.applyShift(B, {
          localDate: "2026-11-30",
          moves: [{ ...ref, toStart: 400, toEnd: 410 }],
        }),
      ).rejects.toBeInstanceOf(errors.NotFoundError);

      const aTemplate = (await routine.listTemplates(A))[0];
      await expect(
        day.applyTemplateToDay(B, { localDate: "2026-12-01", templateId: aTemplate.id }),
      ).rejects.toBeInstanceOf(errors.NotFoundError);

      const batch = await t.db.activityEvent.findFirstOrThrow({ where: { userId: A.userId, batchId: { not: null } } });
      await expect(day.undoShift(B, { batchId: batch.batchId! })).rejects.toBeInstanceOf(errors.NotFoundError);

      // A's activity is untouched, and B's own view of that date has none of A's rows.
      expect((await fresh(a.id)).status).toBe("upcoming");
      const bDay = await day.getDay(B, "2026-11-30");
      expect(bDay.activities.every((x) => x.userId === B.userId)).toBe(true);
    });
  });
});
