import type { Metadata } from "next";
import { Suspense } from "react";
import { AssessmentsView } from "@/components/pulse/assessments/assessments-view";
import { InsightsHeader } from "@/components/pulse/insights/insights-header";
import { InsightsSkeleton } from "@/components/pulse/insights/insights-skeleton";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { compareAssessments, getAssessmentSchedule, listAssessments } from "@/modules/assessments";

export const metadata: Metadata = { title: "Fitness assessments" };

async function Content() {
  const ctx = await getAppCtx();
  // The schedule is created on first view, so it must be read before the lists that join against it.
  const schedule = await getAssessmentSchedule(ctx);
  const [assessments, comparison] = await Promise.all([listAssessments(ctx), compareAssessments(ctx)]);
  return <AssessmentsView schedule={schedule} assessments={assessments} comparison={comparison} tz={ctx.tz} today={todayIn(ctx.tz)} />;
}

export default function AssessmentsPage() {
  return (
    <div className="py-4 md:py-6">
      <InsightsHeader title="Fitness assessments" description="Four gentle checks every 4 weeks, to see how your fitness is changing." />
      <div className="mt-6">
        <Suspense fallback={<InsightsSkeleton />}>
          <Content />
        </Suspense>
      </div>
    </div>
  );
}
