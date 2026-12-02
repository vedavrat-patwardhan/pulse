"use client";

import { useEffect } from "react";
import { saveAndroidReminderLogsAction } from "@/app/(app)/me/notifications/reminder-log-action";
import { toast } from "@/components/toast-stack";
import { ANDROID_RESUMED, androidRequest, inPulseAndroid } from "../android-bridge";

export function AndroidReminderLogs({ userId }: { userId: string }) {
  useEffect(() => {
    if (!inPulseAndroid()) return;
    let stopped = false;
    let syncing = false;
    const sync = async () => {
      if (stopped || syncing || !navigator.onLine || document.visibilityState !== "visible") return;
      syncing = true;
      try {
        while (!stopped) {
          const logs = await androidRequest<unknown[]>("pendingReminderLogs", userId);
          if (stopped || !Array.isArray(logs) || logs.length === 0) break;
          const result = await saveAndroidReminderLogsAction(logs);
          if (stopped || !result.ok || result.data.saved.length === 0) break;
          const ids = result.data.saved;
          const acknowledged = await androidRequest<boolean>("acknowledgeReminderLogs", { owner: userId, ids });
          if (stopped || !acknowledged) break;
          toast.success(ids.length === 1 ? "Reminder log synced" : `${ids.length} reminder logs synced`);
          if (logs.length < 20 || ids.length < logs.length) break;
        }
      } catch {
        // Retry on reconnect or the next time Pulse opens.
      } finally {
        syncing = false;
      }
    };

    void sync();
    window.addEventListener("online", sync);
    window.addEventListener(ANDROID_RESUMED, sync);
    document.addEventListener("visibilitychange", sync);
    const timer = window.setInterval(sync, 60_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener(ANDROID_RESUMED, sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [userId]);
  return null;
}
