import type { Metadata } from "next";
import { Suspense } from "react";
import { MeHeader } from "@/components/pulse/me/me-header";
import { SleepSkeleton } from "@/components/pulse/sleep/sleep-skeleton";
import { SleepView } from "@/components/pulse/sleep/sleep-view";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getSleepRange } from "@/modules/sleep";

export const metadata: Metadata = { title: "Sleep", robots: { index: false, follow: false } };

// The longest range (90 days) is fetched once; the 7/30/90 switch is client state over it.
async function SleepContent() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const range = await getSleepRange(ctx, { from: addDays(today, -89), to: today });
  return (
    <div className="motion-fade">
      <SleepView today={today} days={range.days} targets={range.targets} />
    </div>
  );
}

export default function SleepPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Sleep" description="How long, how regular, and how it compares with your target." />
      <div className="mt-6">
        <Suspense fallback={<SleepSkeleton />}>
          <SleepContent />
        </Suspense>
      </div>
    </div>
  );
}
