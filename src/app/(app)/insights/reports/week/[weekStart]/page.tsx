import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InsightsHeader } from "@/components/pulse/insights/insights-header";
import { InsightsSkeleton } from "@/components/pulse/insights/insights-skeleton";
import { PrintStyles } from "@/components/pulse/reports/print-styles";
import { ReportView } from "@/components/pulse/reports/report-view";
import { NotFoundError } from "@/lib/errors";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays, isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { isMonday } from "@/modules/analytics/domain/dates";
import { getWeeklyReport } from "@/modules/reports";

export const metadata: Metadata = { title: "Weekly report" };

type Params = Promise<{ weekStart: string }>;

async function Content({ params }: { params: Params }) {
  const { weekStart } = await params;
  if (!isLocalDate(weekStart) || !isMonday(weekStart)) notFound();
  const ctx = await getAppCtx();
  let report;
  try {
    report = await getWeeklyReport(ctx, { weekStart });
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const nextWeek = addDays(weekStart, 7);
  const hasNext = nextWeek <= todayIn(ctx.tz);
  return (
    <div className="py-4 md:py-6">
      <PrintStyles />
      <InsightsHeader title={report.title} breadcrumbs={[{ label: "Insights", href: "/insights" }, { label: "Reports", href: "/insights/reports" }]} />
      <div className="mt-4">
        <ReportView
          report={report}
          nav={{ prev: `/insights/reports/week/${addDays(weekStart, -7)}`, next: hasNext ? `/insights/reports/week/${nextWeek}` : null, kindLabel: "week" }}
        />
      </div>
    </div>
  );
}

export default function WeeklyReportPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<InsightsSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
