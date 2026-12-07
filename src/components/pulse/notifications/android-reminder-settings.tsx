"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { ANDROID_REMINDER_STATUS, ANDROID_RESUMED, androidRequest, type AndroidReminderStatus } from "../android-bridge";

export function AndroidReminderSettings({ tz }: { tz: string }) {
  const [status, setStatus] = useState<AndroidReminderStatus>();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const result = await androidRequest<AndroidReminderStatus>("reminderStatus");
      if (active) setStatus(result);
    };
    const update = (event: Event) => setStatus((event as CustomEvent<AndroidReminderStatus>).detail);
    void refresh();
    window.addEventListener(ANDROID_RESUMED, refresh);
    window.addEventListener(ANDROID_REMINDER_STATUS, update);
    return () => {
      active = false;
      window.removeEventListener(ANDROID_RESUMED, refresh);
      window.removeEventListener(ANDROID_REMINDER_STATUS, update);
    };
  }, []);

  const allow = () => startTransition(async () => {
    const result = await androidRequest<AndroidReminderStatus>("allowNotifications", undefined, 120_000);
    if (result) setStatus(result);
  });
  const test = () => startTransition(async () => {
    const sent = await androidRequest<boolean>("testReminder");
    if (sent) toast.success("Test notification sent");
    else toast.error("Check that Pulse’s water notification channel is enabled in Android settings.");
  });
  const next = status?.nextReminder ? new Intl.DateTimeFormat(undefined, {
    timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit",
  }).format(status.nextReminder) : null;

  return (
    <section aria-label="This device" className="border-t border-border pt-4">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">This device</h2>
      <p className="mt-2 text-[15px]" aria-live="polite">
        {status === undefined ? "Checking Android notifications…" : status.notifications ? "Android reminders are on" : "Android reminders are off"}
      </p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        Set your Water and Movement breaks reminders below. Pulse can deliver them offline and when the app is closed.
        {status?.notifications && !status.exact && " Allow exact alarms for closer timing."}
      </p>
      {status?.notifications && next && <p className="mt-2 text-sm text-foreground">Next reminder {next}</p>}
      {status && (
        <div className="mt-3 flex flex-wrap gap-2">
          {status.notifications ? (
            <>
              {!status.exact && <Button onClick={() => void androidRequest("allowExact")}>Allow exact alarms</Button>}
              {status.sounds ? <Button variant="outline" onClick={() => void androidRequest("reminderSounds")}>Reminder sounds</Button>
                : status.actions && <Button variant="outline" onClick={test} loading={pending}>Send test notification</Button>}
              <Button variant="outline" onClick={() => void androidRequest("notificationSettings")}>Android notification settings</Button>
            </>
          ) : <Button size="md" onClick={allow} loading={pending}>Turn on notifications</Button>}
        </div>
      )}
    </section>
  );
}
