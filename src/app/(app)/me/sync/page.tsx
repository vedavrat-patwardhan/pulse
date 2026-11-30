import type { Metadata } from "next";
import { Suspense } from "react";
import { MeHeader } from "@/components/pulse/me/me-header";
import { SyncView } from "@/components/pulse/sync/sync-view";
import { getAppCtx } from "@/lib/get-ctx";
import { listConflicts } from "@/modules/sync";

export const metadata: Metadata = { title: "Sync & offline", robots: { index: false, follow: false } };

async function SyncContent() {
  const ctx = await getAppCtx();
  const conflicts = await listConflicts(ctx);
  return (
    <div className="motion-fade">
      <SyncView conflicts={conflicts} tz={ctx.tz} />
    </div>
  );
}

export default function SyncPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Sync & offline" description="Changes made offline are kept on this device and sent when you're back online." />
      <div className="mt-6">
        <Suspense>
          <SyncContent />
        </Suspense>
      </div>
    </div>
  );
}
