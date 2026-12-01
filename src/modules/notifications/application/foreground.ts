import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { WINDOW_MS } from "../domain/due";
import { handlesAndroidAlarm } from "../domain/android-reminders";
import { quietHoursFromSettings } from "../domain/quiet-settings";
import type { ReminderNotification } from "../domain/types";
import { findRules, toRuleForDue } from "../infrastructure/rules-repository";
import { vacationDatesInRange } from "@/modules/vacation/application/vacations";
import { evaluateUser } from "./evaluate";

/**
 * Foreground fallback for devices without push: what is due now, shown as an in-app toast.
 * The rules are claimed (lastSentAt) so the same 5-minute slot is never shown twice, and a
 * push sent by the cron tick for the same slot is not repeated here either.
 */
export async function checkDueReminders(ctx: Ctx, now: Date = new Date(), androidAlarms = false): Promise<ReminderNotification | null> {
  const today = todayIn(ctx.tz, now);
  const [rows, settings, activities, vacation] = await Promise.all([
    findRules(db, ctx.userId),
    db.userSettings.findUnique({
      where: { userId: ctx.userId },
      select: { quietHoursStartMinute: true, quietHoursEndMinute: true, reminderPrefs: true },
    }),
    db.plannedActivity.findMany({
      where: { userId: ctx.userId, deletedAt: null, status: "upcoming", dailyPlan: { localDate: toDbDate(today) } },
      select: { category: true, plannedStartMinute: true, title: true },
    }),
    vacationDatesInRange(ctx.userId, today, today),
  ]);
  const notification = evaluateUser({
    rules: rows.map(toRuleForDue).filter((r) => r !== null).filter((r) => !androidAlarms || !handlesAndroidAlarm(r)),
    nowUtc: now,
    tz: ctx.tz,
    quietHours: settings ? quietHoursFromSettings(settings) : null,
    todaysActivities: activities,
    onVacation: vacation.has(today),
  });
  if (!notification) return null;

  const windowStart = new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS);
  const claimed = await db.reminderRule.updateMany({
    where: {
      userId: ctx.userId,
      id: { in: notification.ruleIds },
      OR: [{ lastSentAt: null }, { lastSentAt: { lt: windowStart } }],
    },
    data: { lastSentAt: now },
  });
  return claimed.count > 0 ? notification : null;
}
