import type { Metadata } from "next";
import { Suspense } from "react";
import { InsightsHeader } from "@/components/pulse/insights/insights-header";
import { InsightsSkeleton } from "@/components/pulse/insights/insights-skeleton";
import { ReportsList } from "@/components/pulse/reports/reports-list";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { isoWeekStart } from "@/modules/analytics/domain/dates";
import { recentMonths, recentWeeks } from "@/modules/reports/domain/periods";

export const metadata: Metadata = { title: "Reports" };

async function Content() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  return (
    <ReportsList
      weeks={recentWeeks(today, 12)}
      months={recentMonths(today, 12)}
      currentWeek={isoWeekStart(today)}
      currentMonth={today.slice(0, 7)}
    />
  );
}

export default function ReportsPage() {
  return (
    <div className="py-4 md:py-6">
      <InsightsHeader title="Reports" description="Weekly and monthly summaries written from your own logs." />
      <div className="mt-6">
        <Suspense fallback={<InsightsSkeleton />}>
          <Content />
        </Suspense>
      </div>
    </div>
  );
}
