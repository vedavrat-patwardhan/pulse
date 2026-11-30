"use client";

import { useEffect } from "react";
import { checkDueRemindersAction } from "@/app/(app)/me/notifications/actions";
import { toast } from "@/components/toast-stack";
import { isPushActiveOnDevice } from "@/components/pwa/push";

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

    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        if (await isPushActiveOnDevice()) return;
        const res = await checkDueRemindersAction();
        if (!cancelled && res.ok && res.data) toast(res.data.body, { duration: 10_000 });
      } catch {
        // Reminders are a convenience; never surface errors from the background check.
      } finally {
        busy = false;
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), EVERY_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
