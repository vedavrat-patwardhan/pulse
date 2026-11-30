import type { Metadata } from "next";
import { Suspense } from "react";
import { MeHeader } from "@/components/pulse/me/me-header";
import { NotificationsView } from "@/components/pulse/notifications/notifications-view";
import { getAppCtx } from "@/lib/get-ctx";
import { countPushSubscriptions, getPausedUntil, getQuietHours, listRules, syncRulesFromPrefs } from "@/modules/notifications";

export const metadata: Metadata = { title: "Notifications", robots: { index: false, follow: false } };

async function NotificationsContent() {
  const ctx = await getAppCtx();
  // Default rules are created here the first time (and for any kind added later); idempotent.
  await syncRulesFromPrefs(ctx);
  const [rules, quietHours, devices, pausedUntil] = await Promise.all([
    listRules(ctx),
    getQuietHours(ctx),
    countPushSubscriptions(ctx),
    getPausedUntil(ctx),
  ]);
  return (
    <div className="motion-fade">
      <NotificationsView rules={rules} quietHours={quietHours} deviceCount={devices} pausedUntil={pausedUntil?.toISOString() ?? null} tz={ctx.tz} />
    </div>
  );
}

export default function NotificationsPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Notifications" description="Gentle reminders, on your terms. PULSE works fully without them." />
      <div className="mt-6">
        <Suspense>
          <NotificationsContent />
        </Suspense>
      </div>
    </div>
  );
}
