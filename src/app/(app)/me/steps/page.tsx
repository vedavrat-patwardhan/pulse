import type { Metadata } from "next";
import { Suspense } from "react";
import { MeHeader } from "@/components/pulse/me/me-header";
import { StepsSkeleton } from "@/components/pulse/steps/steps-skeleton";
import { StepsView } from "@/components/pulse/steps/steps-view";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getStepsRange } from "@/modules/steps";

export const metadata: Metadata = { title: "Steps", robots: { index: false, follow: false } };

async function StepsContent() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const range = await getStepsRange(ctx, { from: addDays(today, -29), to: today });
  return (
    <div className="motion-fade">
      <StepsView today={today} days={range.days} target={range.target} stats={range.stats} />
    </div>
  );
}

export default function StepsPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Steps" description="Your daily count against your target." />
      <div className="mt-6">
        <Suspense fallback={<StepsSkeleton />}>
          <StepsContent />
        </Suspense>
      </div>
    </div>
  );
}
