"use server";

import { runAction } from "@/lib/run-action";
import { handlesAndroidAlarm } from "@/modules/notifications/domain/android-reminders";
import { listVacations } from "@/modules/vacation/application/vacations";
import {
  checkDueReminders,
  getQuietHours,
  listRules,
  deletePushSubscription,
  pauseUntilTomorrow,
  resumeAll,
  savePushSubscription,
  sendTestNotification,
  setQuietHours,
  snoozeAll,
  updateRule,
  type DeletePushSubscriptionInput,
  type QuietHoursInput,
  type SavePushSubscriptionInput,
  type UpdateRuleInput,
} from "@/modules/notifications";

const PATHS = ["/me/notifications"] as const;

export async function updateRuleAction(input: UpdateRuleInput) {
  return runAction(PATHS, (ctx) => updateRule(ctx, input));
}

export async function setQuietHoursAction(input: QuietHoursInput) {
  return runAction(PATHS, (ctx) => setQuietHours(ctx, input));
}

export async function pauseAction(mode: "hour" | "tomorrow" | "resume") {
  return runAction(PATHS, (ctx) =>
    mode === "hour" ? snoozeAll(ctx, { minutes: 60 }) : mode === "tomorrow" ? pauseUntilTomorrow(ctx) : resumeAll(ctx),
  );
}

export async function savePushSubscriptionAction(input: SavePushSubscriptionInput) {
  return runAction(PATHS, (ctx) => savePushSubscription(ctx, input));
}

export async function deletePushSubscriptionAction(input: DeletePushSubscriptionInput) {
  return runAction(PATHS, (ctx) => deletePushSubscription(ctx, input));
}

export async function sendTestNotificationAction() {
  return runAction([], (ctx) => sendTestNotification(ctx));
}

/** Polled by the foreground ticker. Server time decides what is due, never the client's clock. */
export async function checkDueRemindersAction(androidAlarms = false) {
  return runAction([], (ctx) => checkDueReminders(ctx, new Date(), androidAlarms === true));
}

export async function androidReminderSettingsAction() {
  return runAction([], async (ctx) => {
    const [rules, quiet, vacations] = await Promise.all([listRules(ctx), getQuietHours(ctx), listVacations(ctx)]);
    return {
      owner: ctx.userId,
      zone: ctx.tz,
      quiet,
      vacations: [...(vacations.current ? [vacations.current] : []), ...vacations.upcoming].map(({ startDate, endDate }) => ({ startDate, endDate })),
      rules: rules.filter((rule) => rule.enabled).filter(handlesAndroidAlarm).map(({ kind, schedule, respectQuietHours, snoozedUntil }) => ({
        kind: kind === "water" ? "water" : "walk",
        from: schedule.type === "fixed" ? schedule.minute : schedule.fromMinute,
        until: schedule.type === "fixed" ? schedule.minute : schedule.toMinute,
        every: schedule.type === "fixed" ? 1440 : schedule.everyMin,
        days: schedule.weekdays?.length ? schedule.weekdays.reduce((mask, day) => mask | (1 << day), 0) : 127,
        respectQuietHours,
        snoozedUntil: snoozedUntil?.getTime() ?? 0,
      })),
    };
  });
}
