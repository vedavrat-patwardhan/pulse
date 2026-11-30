import { db } from "@/lib/db";
import { addDays, fromDbDate, toDbDate } from "@/lib/local-date";
import { DEFAULT_TZ, isValidTimeZone, todayIn } from "@/lib/time";
import { quietHoursFromSettings } from "../domain/quiet-settings";
import type { PlannedForDue } from "../domain/types";
import { toRuleForDue } from "../infrastructure/rules-repository";
import { vacationDatesForUsers } from "@/modules/vacation/application/vacations";
import { pushToSubscriptions } from "./dispatch";
import { evaluateUser } from "./evaluate";

const BATCH = 50;

export type TickResult = {
  users: number;
  notifications: number;
  deviceSends: number;
  failedSends: number;
  removedSubscriptions: number;
  userErrors: number;
};

/**
 * The 5-minute tick (system job, not a user request). For every user with enabled rules and at
 * least one push subscription: compute what is due in their timezone, send one coalesced
 * notification to each device and mark the rules sent. One user's failure never stops the rest.
 * `options.userIds` restricts the run to specific users (tests; the cron route never passes it).
 */
export async function runReminderTick(nowUtc: Date, options: { userIds?: string[] } = {}): Promise<TickResult> {
  const result: TickResult = { users: 0, notifications: 0, deviceSends: 0, failedSends: 0, removedSubscriptions: 0, userErrors: 0 };
  let cursor: string | undefined;

  for (;;) {
    const users = await db.userProfile.findMany({
      where: { ...(options.userIds ? { id: { in: options.userIds } } : {}), pushSubscriptions: { some: {} }, reminderRules: { some: { enabled: true, deletedAt: null } } },
      select: { id: true },
      orderBy: { id: "asc" },
      take: BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (users.length === 0) break;
    cursor = users[users.length - 1].id;
    const ids = users.map((u) => u.id);

    let loaded: Awaited<ReturnType<typeof loadBatch>>;
    try {
      loaded = await loadBatch(ids, nowUtc);
    } catch (err) {
      result.userErrors += ids.length;
      console.error("[reminders] batch load failed", err instanceof Error ? err.name : "error");
      if (users.length < BATCH) break;
      continue;
    }

    for (const userId of ids) {
      result.users++;
      try {
        const data = loaded.get(userId);
        if (!data) continue;
        const notification = evaluateUser({
          rules: data.rules,
          nowUtc,
          tz: data.tz,
          quietHours: data.quietHours,
          todaysActivities: data.activities,
          onVacation: data.vacationDates.has(todayIn(data.tz, nowUtc)),
        });
        if (!notification || data.subs.length === 0) continue;
        const sent = await pushToSubscriptions(userId, data.subs, notification);
        result.deviceSends += sent.sent;
        result.failedSends += sent.failed;
        result.removedSubscriptions += sent.removed;
        if (sent.sent > 0) {
          result.notifications++;
          await db.reminderRule.updateMany({ where: { userId, id: { in: notification.ruleIds } }, data: { lastSentAt: nowUtc } });
        }
      } catch (err) {
        result.userErrors++;
        console.error("[reminders] user failed", err instanceof Error ? err.name : "error");
      }
    }
    if (users.length < BATCH) break;
  }
  return result;
}

async function loadBatch(ids: string[], nowUtc: Date) {
  const utcToday = todayIn("UTC", nowUtc);
  const [settings, rules, subs, activities, vacations] = await Promise.all([
    db.userSettings.findMany({
      where: { userId: { in: ids } },
      select: { userId: true, timezone: true, quietHoursStartMinute: true, quietHoursEndMinute: true, reminderPrefs: true },
    }),
    db.reminderRule.findMany({ where: { userId: { in: ids }, deletedAt: null } }),
    db.pushSubscription.findMany({ where: { userId: { in: ids } }, select: { id: true, userId: true, endpoint: true, p256dh: true, auth: true } }),
    // Local dates can differ from the UTC date by a day either way.
    db.plannedActivity.findMany({
      where: {
        userId: { in: ids },
        deletedAt: null,
        status: "upcoming",
        dailyPlan: { localDate: { gte: toDbDate(addDays(utcToday, -1)), lte: toDbDate(addDays(utcToday, 1)) } },
      },
      select: { userId: true, category: true, plannedStartMinute: true, title: true, dailyPlan: { select: { localDate: true } } },
    }),
    // Vacation days are inactive: no reminders. Same +-1 day window as the activities above.
    vacationDatesForUsers(ids, addDays(utcToday, -1), addDays(utcToday, 1)),
  ]);

  const byUser = new Map<string, { tz: string; quietHours: ReturnType<typeof quietHoursFromSettings>; rules: NonNullable<ReturnType<typeof toRuleForDue>>[]; subs: typeof subs; activities: PlannedForDue[]; vacationDates: ReadonlySet<string> }>();
  for (const s of settings) {
    let tz = s.timezone || DEFAULT_TZ;
    if (!isValidTimeZone(tz)) {
      console.error("[reminders] invalid timezone, using default", s.userId);
      tz = DEFAULT_TZ;
    }
    byUser.set(s.userId, { tz, quietHours: quietHoursFromSettings(s), rules: [], subs: [], activities: [], vacationDates: vacations.get(s.userId) ?? new Set<string>() });
  }
  for (const r of rules) {
    const rule = toRuleForDue(r);
    if (rule) byUser.get(r.userId)?.rules.push(rule);
  }
  for (const s of subs) byUser.get(s.userId)?.subs.push(s);
  for (const a of activities) {
    const u = byUser.get(a.userId);
    if (!u) continue;
    try {
      if (fromDbDate(a.dailyPlan.localDate) === todayIn(u.tz, nowUtc)) {
        u.activities.push({ category: a.category, plannedStartMinute: a.plannedStartMinute, title: a.title });
      }
    } catch (err) {
      console.error("[reminders] could not compute local day", err instanceof Error ? err.name : "error");
    }
  }
  return byUser;
}
