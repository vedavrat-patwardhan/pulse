"use server";

import { runAction } from "@/lib/run-action";
import { getAndroidReminderSettings } from "@/modules/notifications/application/android-settings";
import {
  checkDueReminders,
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
  return runAction([], getAndroidReminderSettings);
}
