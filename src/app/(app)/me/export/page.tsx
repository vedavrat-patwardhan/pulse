import type { Metadata } from "next";
import { Suspense } from "react";
import { ExportView } from "@/components/pulse/export/export-view";
import { MeHeader } from "@/components/pulse/me/me-header";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Data export", robots: { index: false, follow: false } };

async function ExportContent() {
  const ctx = await getAppCtx();
  return (
    <div className="motion-fade">
      <ExportView today={todayIn(ctx.tz)} />
    </div>
  );
}

export default function ExportPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Data export" description="Download your data as JSON or CSV." />
      <div className="mt-6">
        <Suspense>
          <ExportContent />
        </Suspense>
      </div>
    </div>
  );
}
