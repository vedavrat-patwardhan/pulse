"use client";

import { useEffect } from "react";
import { androidReminderSettingsAction, checkDueRemindersAction } from "@/app/(app)/me/notifications/actions";
import { toast } from "@/components/toast-stack";
import { isPushActiveOnDevice } from "@/components/pwa/push";
import { ANDROID_REMINDERS_CHANGED, ANDROID_REMINDER_STATUS, ANDROID_RESUMED, androidRequest, inPulseAndroid, type AndroidReminderStatus } from "../android-bridge";

const EVERY_MS = 60_000;

/**
 * In-app reminders for devices without push (including iPhones where PULSE isn't on the Home
 * Screen). While the app is visible it asks the server once a minute what is due and shows it
 * as a toast. Stays silent when this device has push on, so nothing shows twice.
 * Renders nothing. Mount once inside the app shell, next to the Toaster.
 */
export function ReminderTicker() {
  useEffect(() => {
    let cancelled = false;
    let busy = false;
    const android = inPulseAndroid();
    let syncing = false;
    let syncAgain = false;

    const syncAndroid = async () => {
      if (!android || !navigator.onLine || document.visibilityState !== "visible") return;
      if (syncing) {
        syncAgain = true;
        return;
      }
      syncing = true;
      try {
        const settings = await androidReminderSettingsAction();
        if (!cancelled && settings.ok) {
          const status = await androidRequest<AndroidReminderStatus>("syncReminders", settings.data);
          if (!cancelled && status) window.dispatchEvent(new CustomEvent(ANDROID_REMINDER_STATUS, { detail: status }));
        }
      } catch {
        // Android keeps its last saved schedule while offline.
      } finally {
        syncing = false;
        if (syncAgain && !cancelled) {
          syncAgain = false;
          void syncAndroid();
        }
      }
    };

    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        if (await isPushActiveOnDevice()) return;
        const device = android ? await androidRequest<AndroidReminderStatus>("reminderStatus") : undefined;
        const res = await checkDueRemindersAction(device?.notifications === true && device.configured);
        if (!cancelled && res.ok && res.data) toast(res.data.body, { duration: 10_000 });
      } catch {
        // Reminders are a convenience; never surface errors from the background check.
      } finally {
        busy = false;
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), EVERY_MS);
    if (android) void syncAndroid();
    const androidTimer = android ? window.setInterval(() => void syncAndroid(), 5 * EVERY_MS) : undefined;
    const onSync = () => void syncAndroid();
    const onVisible = () => {
      void check();
      onSync();
    };
    document.addEventListener("visibilitychange", onVisible);
    if (android) {
      window.addEventListener("online", onSync);
      window.addEventListener(ANDROID_RESUMED, onSync);
      window.addEventListener(ANDROID_REMINDERS_CHANGED, onSync);
    }
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (androidTimer !== undefined) window.clearInterval(androidTimer);
      window.removeEventListener("online", onSync);
      window.removeEventListener(ANDROID_RESUMED, onSync);
      window.removeEventListener(ANDROID_REMINDERS_CHANGED, onSync);
    };
  }, []);

  return null;
}
