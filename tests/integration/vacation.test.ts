import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: (...a: unknown[]) => sendNotification(...a) } }));

process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||= "test-public-key";
process.env.VAPID_PRIVATE_KEY ||= "test-private-key";
process.env.VAPID_SUBJECT ||= "mailto:test@example.test";
if (!hasDb) console.warn("[integration] Skipping vacation tests: DATABASE_URL is not set.");

const date = (d: string) => new Date(`${d}T00:00:00.000Z`);

// 2026-12-07 is a Monday (Gym day), 12-08 a Tuesday (Run day), 12-09 a Wednesday.
describe.skipIf(!hasDb)("vacation module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let v: typeof import("@/modules/vacation");
  let day: typeof import("@/modules/day");
  let routine: typeof import("@/modules/routine");
  let notifications: typeof import("@/modules/notifications");
  let reports: typeof import("@/modules/reports");
  let errors: typeof import("@/lib/errors");
  let time: typeof import("@/lib/time");
  let ld: typeof import("@/lib/local-date");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  let today: string;

  beforeAll(async () => {
    t = await createTestUsers(2);
    [v, day, routine, notifications, reports, errors, time, ld] = await Promise.all([
      import("@/modules/vacation"),
      import("@/modules/day"),
      import("@/modules/routine"),
      import("@/modules/notifications"),
      import("@/modules/reports"),
      import("@/lib/errors"),
      import("@/lib/time"),
      import("@/lib/local-date"),
    ]);
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    today = time.todayIn(A.tz);
    await routine.createDefaultTemplates(A);
    await t.db.userSettings.upsert({ where: { userId: A.userId }, create: { userId: A.userId, timezone: A.tz }, update: { timezone: A.tz } });
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  const clear = () => t.db.vacation.deleteMany({ where: { userId: { in: [A.userId, B.userId] } } });

  describe("start, update, end, delete", () => {
    it("starts idempotently and lists it as upcoming", async () => {
      await clear();
      const id = randomUUID();
      const input = { id, startDate: ld.addDays(today, 5), endDate: ld.addDays(today, 9), note: "  Goa  " };
      const first = await v.startVacation(A, input);
      expect(first).toMatchObject({ id, startDate: input.startDate, endDate: input.endDate, note: "Goa", version: 1 });
      const replay = await v.startVacation(A, input);
      expect(replay.version).toBe(1);
      expect(await t.db.vacation.count({ where: { userId: A.userId } })).toBe(1);

      const list = await v.listVacations(A);
      expect(list.current).toBeNull();
      expect(list.upcoming.map((x) => x.id)).toEqual([id]);
      expect(list.past).toEqual([]);
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "vacation", entityId: id, action: "create" } })).toBe(1);
    });

    it("rejects overlaps, reversed ranges and ranges over 366 days with clear messages", async () => {
      const existing = (await v.listVacations(A)).upcoming[0]!;
      await expect(v.startVacation(A, { id: randomUUID(), startDate: existing.endDate, endDate: ld.addDays(existing.endDate, 3) })).rejects.toThrow(/overlap another vacation/);
      await expect(v.startVacation(A, { id: randomUUID(), startDate: "2030-02-02", endDate: "2030-02-01" })).rejects.toBeInstanceOf(errors.InvalidInputError);
      await expect(v.startVacation(A, { id: randomUUID(), startDate: "2030-01-01", endDate: "2031-01-02" })).rejects.toThrow(/at most 366/);
      // Adjacent days are fine.
      const adjacent = await v.startVacation(A, { id: randomUUID(), startDate: ld.addDays(existing.endDate, 1), endDate: ld.addDays(existing.endDate, 2) });
      await v.deleteVacation(A, { id: adjacent.id, baseVersion: adjacent.version });
    });

    it("updates with a version check, re-validating overlap against the others", async () => {
      const cur = (await v.listVacations(A)).upcoming[0]!;
      const other = await v.startVacation(A, { id: randomUUID(), startDate: ld.addDays(today, 20), endDate: ld.addDays(today, 22) });
      const updated = await v.updateVacation(A, { id: cur.id, baseVersion: cur.version, patch: { endDate: ld.addDays(today, 10), note: null } });
      expect(updated).toMatchObject({ version: 2, endDate: ld.addDays(today, 10), note: null });
      await expect(v.updateVacation(A, { id: cur.id, baseVersion: 1, patch: { note: "stale" } })).rejects.toBeInstanceOf(errors.ConflictError);
      await expect(v.updateVacation(A, { id: cur.id, baseVersion: 2, patch: { endDate: ld.addDays(today, 21) } })).rejects.toThrow(/overlap/);
      await expect(v.updateVacation(A, { id: cur.id, baseVersion: 2, patch: { startDate: ld.addDays(today, 11) } })).rejects.toBeInstanceOf(errors.InvalidInputError);
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "vacation", entityId: cur.id, action: "update" } })).toBe(1);
      await v.deleteVacation(A, { id: other.id, baseVersion: other.version });
    });

    it("answers getVacationOn and vacationDatesInRange", async () => {
      const cur = (await v.listVacations(A)).upcoming[0]!;
      expect((await v.getVacationOn(A, cur.startDate))?.id).toBe(cur.id);
      expect((await v.getVacationOn(A, cur.endDate))?.id).toBe(cur.id);
      expect(await v.getVacationOn(A, ld.addDays(cur.startDate, -1))).toBeNull();
      expect(await v.getVacationOn(A, ld.addDays(cur.endDate, 1))).toBeNull();
      const dates = await v.vacationDatesInRange(A.userId, ld.addDays(cur.startDate, -2), ld.addDays(cur.startDate, 1));
      expect([...dates].sort()).toEqual([cur.startDate, ld.addDays(cur.startDate, 1)]);
    });

    it("soft-deletes with a version check", async () => {
      const cur = (await v.listVacations(A)).upcoming[0]!;
      await expect(v.deleteVacation(A, { id: cur.id, baseVersion: 99 })).rejects.toBeInstanceOf(errors.ConflictError);
      await v.deleteVacation(A, { id: cur.id, baseVersion: cur.version });
      expect((await v.listVacations(A)).upcoming).toEqual([]);
      expect((await t.db.vacation.findUniqueOrThrow({ where: { id: cur.id } })).deletedAt).not.toBeNull();
      await expect(v.deleteVacation(A, { id: cur.id, baseVersion: cur.version + 1 })).rejects.toBeInstanceOf(errors.NotFoundError);
      expect(await v.vacationDatesInRange(A.userId, cur.startDate, cur.endDate)).toEqual(new Set());
    });

    it("ends the current vacation: yesterday when it began earlier, deleted when it starts today, null when none", async () => {
      await clear();
      expect(await v.endVacation(A)).toBeNull();

      const started = await v.startVacation(A, { id: randomUUID(), startDate: ld.addDays(today, -3), endDate: ld.addDays(today, 3) });
      expect((await v.listVacations(A)).current?.id).toBe(started.id);
      const ended = await v.endVacation(A, { id: started.id });
      expect(ended).toMatchObject({ id: started.id, endDate: ld.addDays(today, -1), version: 2 });
      const list = await v.listVacations(A);
      expect(list.current).toBeNull();
      expect(list.past.map((x) => x.id)).toEqual([started.id]);

      const startsToday = await v.startVacation(A, { id: randomUUID(), startDate: today, endDate: ld.addDays(today, 4) });
      const gone = await v.endVacation(A);
      expect(gone?.id).toBe(startsToday.id);
      expect((await t.db.vacation.findUniqueOrThrow({ where: { id: startsToday.id } })).deletedAt).not.toBeNull();
      expect(await v.endVacation(A)).toBeNull();

      // An id that is not the active vacation ends nothing.
      const future = await v.startVacation(A, { id: randomUUID(), startDate: ld.addDays(today, 8), endDate: ld.addDays(today, 9) });
      expect(await v.endVacation(A, { id: future.id })).toBeNull();
    });
  });

  describe("daily plans", () => {
    it("does not auto-fill a plan on a vacation day, and leaves existing activities alone", async () => {
      await clear();
      // 12-07 already planned (Gym day) before the vacation; 12-08 and 12-09 are not.
      const before = await day.getOrCreateDailyPlan(A, "2026-12-07");
      expect(before.onVacation).toBe(false);
      const planned = await day.getDay(A, "2026-12-07");
      expect(planned.activities.length).toBeGreaterThan(0);

      const vac = await v.startVacation(A, { id: randomUUID(), startDate: "2026-12-07", endDate: "2026-12-08" });

      const kept = await day.getDay(A, "2026-12-07");
      expect(kept.onVacation).toBe(true);
      expect(kept.vacation).toMatchObject({ id: vac.id, endDate: "2026-12-08" });
      expect(kept.activities.length).toBe(planned.activities.length);
      expect(kept.summary).toMatchObject({ completionPct: null, next: null, overdue: [] });
      expect(kept.drift).toBe(0);

      const empty = await day.getOrCreateDailyPlan(A, "2026-12-08");
      expect(empty).toMatchObject({ created: true, onVacation: true, template: null });
      const emptyDay = await day.getDay(A, "2026-12-08");
      expect(emptyDay.activities).toEqual([]);
      expect(emptyDay.plan.sourceTemplateId).toBeNull();

      // The day after is a normal day again.
      const after = await day.getOrCreateDailyPlan(A, "2026-12-09");
      expect(after).toMatchObject({ onVacation: false, template: expect.anything() });
      expect((await day.getDay(A, "2026-12-09")).activities.length).toBeGreaterThan(0);

      // The week view marks vacation days and shows no template preview for them.
      const week = await day.getWeek(A, "2026-12-07");
      expect(week.map((d) => d.onVacation)).toEqual([true, true, false, false, false, false, false]);
      expect(week[1]?.activities).toEqual([]);

      // Ending (deleting) the vacation: the still-empty plan fills from its template on the next read.
      await v.deleteVacation(A, { id: vac.id, baseVersion: vac.version });
      const backfilled = await day.getDay(A, "2026-12-08");
      expect(backfilled.onVacation).toBe(false);
      expect(backfilled.activities.length).toBeGreaterThan(0);
    });

    it("lets the user add an activity on a vacation day", async () => {
      await clear();
      const vac = await v.startVacation(A, { id: randomUUID(), startDate: "2026-12-14", endDate: "2026-12-15" });
      const added = await day.addActivity(A, { localDate: "2026-12-14", title: "Walk", category: "custom", startMinute: 600, endMinute: 630 });
      expect(added.title).toBe("Walk");
      const d = await day.getDay(A, "2026-12-14");
      expect(d.activities.map((a) => a.title)).toEqual(["Walk"]);
      await v.deleteVacation(A, { id: vac.id, baseVersion: vac.version });
    });
  });

  describe("reminders", () => {
    it("the tick sends nothing to a user on vacation and resumes after", async () => {
      await clear();
      await t.db.reminderRule.deleteMany({ where: { userId: B.userId } });
      await t.db.userSettings.upsert({ where: { userId: B.userId }, create: { userId: B.userId, timezone: B.tz }, update: { timezone: B.tz } });
      const rule = await t.db.reminderRule.create({
        data: { id: randomUUID(), userId: B.userId, kind: "check_in", schedule: { type: "fixed", minute: 12 * 60 }, respectQuietHours: false },
      });
      await notifications.savePushSubscription(B, {
        endpoint: `https://fcm.googleapis.com/fcm/send/vac-${randomUUID()}`,
        keys: { p256dh: "p256dh-key", auth: "auth-key" },
        userAgent: "vitest",
      });
      sendNotification.mockReset();
      sendNotification.mockResolvedValue({});

      const vac = await v.startVacation(B, { id: randomUUID(), startDate: "2026-12-01", endDate: "2026-12-03" });
      const noon = new Date("2026-12-01T06:31:00Z"); // 12:01 IST
      const during = await notifications.runReminderTick(noon, { userIds: [B.userId] });
      expect(during.notifications).toBe(0);
      expect(sendNotification).not.toHaveBeenCalled();
      expect((await t.db.reminderRule.findUniqueOrThrow({ where: { id: rule.id } })).lastSentAt).toBeNull();

      // The foreground (in-app) check is silent too.
      expect(await notifications.checkDueReminders(B, noon)).toBeNull();

      await v.deleteVacation(B, { id: vac.id, baseVersion: vac.version });
      const after = await notifications.runReminderTick(noon, { userIds: [B.userId] });
      expect(after.notifications).toBe(1);
      expect(sendNotification).toHaveBeenCalled();
    });

    it("uses the user's local date at the edge of a vacation", async () => {
      // 2026-12-03 23:00 IST is 17:30Z on the 3rd; 2026-12-04 00:30 IST is 19:00Z on the 3rd (UTC date differs from local).
      await clear();
      await v.startVacation(B, { id: randomUUID(), startDate: "2026-12-04", endDate: "2026-12-04" });
      const vac = await v.vacationDatesInRange(B.userId, "2026-12-03", "2026-12-05");
      expect([...vac]).toEqual(["2026-12-04"]);
      const rule = await t.db.reminderRule.findFirstOrThrow({ where: { userId: B.userId } });
      await t.db.reminderRule.update({ where: { id: rule.id }, data: { schedule: { type: "fixed", minute: 30 } } });
      sendNotification.mockClear();
      const res = await notifications.runReminderTick(new Date("2026-12-03T19:01:00Z"), { userIds: [B.userId] }); // 00:31 IST on the 4th
      expect(res.notifications).toBe(0);
    });
  });

  describe("reports", () => {
    it("the weekly report leaves vacation days out of the rates and says so", async () => {
      await clear();
      const uid = A.userId;
      await t.db.userSettings.update({ where: { userId: uid }, data: { proteinMinG: 130, proteinMaxG: 145 } });
      const meal = async (d: string, proteinG: number) => {
        const m = await t.db.meal.create({ data: { id: randomUUID(), userId: uid, localDate: date(d), type: "lunch", loggedAt: new Date(`${d}T07:00:00Z`) } });
        await t.db.mealEntry.create({
          data: { id: randomUUID(), userId: uid, mealId: m.id, customName: "x", quantity: 1, unit: "serving", kcal: 600, proteinG, carbsG: 50, fatG: 20, loggedAt: new Date(`${d}T07:00:00Z`) },
        });
      };
      // Week of Mon 2026-11-09: in band on 3 days; the two out-of-band days are vacation days.
      for (const [d, p] of [["2026-11-09", 135], ["2026-11-10", 135], ["2026-11-11", 100], ["2026-11-12", 100], ["2026-11-13", 135]] as const) await meal(d, p);

      const plain = await reports.getWeeklyReport(A, { weekStart: "2026-11-09" });
      expect(plain.stats.vacationDays).toBe(0);
      expect(plain.stats.protein.inBand).toEqual({ met: 3, of: 5 });

      await v.startVacation(A, { id: randomUUID(), startDate: "2026-11-11", endDate: "2026-11-12", note: "Trip" });
      const r = await reports.getWeeklyReport(A, { weekStart: "2026-11-09" });
      expect(r.stats.vacationDays).toBe(2);
      expect(r.stats.protein.inBand).toEqual({ met: 3, of: 3 });
      // Logged data still counts as data.
      expect(r.stats.protein.days).toBe(5);
      expect(r.statements.overview.map((s) => s.text)).toContain("You were on vacation for 2 days; they're not counted.");
      expect(r.statements.overview.map((s) => s.text)).toContain("Protein target met 3 of 3 days.");
    });
  });

  describe("isolation", () => {
    it("never shows, edits or deletes another user's vacations", async () => {
      await clear();
      const mine = await v.startVacation(A, { id: randomUUID(), startDate: "2026-12-20", endDate: "2026-12-24" });
      expect((await v.listVacations(B)).upcoming.concat((await v.listVacations(B)).past)).toEqual([]);
      expect(await v.getVacationOn(B, "2026-12-21")).toBeNull();
      expect(await v.vacationDatesInRange(B.userId, "2026-12-01", "2026-12-31")).toEqual(new Set());
      await expect(v.updateVacation(B, { id: mine.id, baseVersion: 1, patch: { note: "mine now" } })).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(v.deleteVacation(B, { id: mine.id, baseVersion: 1 })).rejects.toBeInstanceOf(errors.NotFoundError);
      // B can't take over A's id, and A's overlapping range doesn't block B.
      await expect(v.startVacation(B, { id: mine.id, startDate: "2026-12-20", endDate: "2026-12-24" })).rejects.toBeInstanceOf(errors.NotFoundError);
      const theirs = await v.startVacation(B, { id: randomUUID(), startDate: "2026-12-20", endDate: "2026-12-24" });
      expect(theirs.id).not.toBe(mine.id);
      expect((await t.db.vacation.findUniqueOrThrow({ where: { id: mine.id } })).userId).toBe(A.userId);
    });
  });
});
