"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  deletePushSubscriptionAction,
  savePushSubscriptionAction,
  sendTestNotificationAction,
} from "@/app/(app)/me/notifications/actions";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { disablePush, enablePush, getDeviceSubscription, getPermission, getPushSupport, type PushSupport } from "@/components/pwa/push";

type DeviceState = { support: PushSupport; permission: NotificationPermission | "unsupported"; subscribed: boolean };

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export function PushStatus({ deviceCount }: { deviceCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<DeviceState | null>(null);

  const refresh = async () => {
    setState({ support: getPushSupport(), permission: getPermission(), subscribed: (await getDeviceSubscription()) !== null });
  };
  useEffect(() => {
    // Browser state is only knowable on the client, after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, []);

  const enable = () =>
    startTransition(async () => {
      if (!PUBLIC_KEY) return void toast.error("Push isn't set up on this server yet.");
      const res = await enablePush(PUBLIC_KEY);
      if (!res.ok) {
        toast.error(
          res.reason === "denied"
            ? "Notifications are blocked. You can allow them in your browser or system settings."
            : "Couldn't turn notifications on here. Reload and try again.",
        );
      } else {
        const saved = await savePushSubscriptionAction(res.subscription);
        if (saved.ok) toast.success("Notifications are on for this device");
        else toast.error(saved.error);
      }
      await refresh();
      router.refresh();
    });

  const disable = () =>
    startTransition(async () => {
      const endpoint = await disablePush();
      if (endpoint) await deletePushSubscriptionAction({ endpoint });
      toast("Notifications are off for this device");
      await refresh();
      router.refresh();
    });

  const test = () =>
    startTransition(async () => {
      const res = await sendTestNotificationAction();
      if (res.ok) toast.success("Test sent");
      else toast.error(res.error);
    });

  const on = state?.subscribed === true && state.permission === "granted";
  const canEnable = state?.support === "supported" && state.permission !== "denied";

  return (
    <section aria-label="This device" className="border-t border-border pt-4">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">This device</h2>
      <p className="mt-2 text-[15px]" aria-live="polite">
        {state === null ? "Checking…" : on ? "Push notifications are on" : "Push notifications are off"}
      </p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
        {state?.support === "ios-needs-install"
          ? "On iPhone and iPad, add PULSE to your Home Screen first (Share, then Add to Home Screen; iOS 16.4 or later), then open it from there to turn notifications on."
          : state?.support === "unsupported"
            ? "This browser can't receive push notifications."
            : state?.permission === "denied"
              ? "Notifications are blocked for PULSE. Allow them in your browser or system settings to turn them on."
              : !on
                ? "You'll only see reminders while PULSE is open."
                : `Reminders arrive even when PULSE is closed.${deviceCount > 1 ? ` ${deviceCount} devices are signed up.` : ""}`}{" "}
        Reminders never block the app.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {!on && canEnable && (
          <Button size="md" onClick={enable} loading={pending}>
            Turn on notifications
          </Button>
        )}
        {on && (
          <>
            <Button variant="outline" onClick={test} disabled={pending}>
              Send a test
            </Button>
            <Button variant="ghost" onClick={disable} disabled={pending}>
              Turn off on this device
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
