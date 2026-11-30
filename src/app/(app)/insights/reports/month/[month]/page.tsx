import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { InsightsHeader } from "@/components/pulse/insights/insights-header";
import { InsightsSkeleton } from "@/components/pulse/insights/insights-skeleton";
import { PrintStyles } from "@/components/pulse/reports/print-styles";
import { ReportView } from "@/components/pulse/reports/report-view";
import { NotFoundError } from "@/lib/errors";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { isMonth, shiftMonth } from "@/modules/analytics/domain/dates";
import { getMonthlyReport } from "@/modules/reports";

export const metadata: Metadata = { title: "Monthly report" };

type Params = Promise<{ month: string }>;

async function Content({ params }: { params: Params }) {
  const { month } = await params;
  if (!isMonth(month)) notFound();
  const ctx = await getAppCtx();
  let report;
  try {
    report = await getMonthlyReport(ctx, { month });
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const next = shiftMonth(month, 1);
  const hasNext = `${next}-01` <= todayIn(ctx.tz);
  return (
    <div className="py-4 md:py-6">
      <PrintStyles />
      <InsightsHeader title={report.title} breadcrumbs={[{ label: "Insights", href: "/insights" }, { label: "Reports", href: "/insights/reports" }]} />
      <div className="mt-4">
        <ReportView
          report={report}
          nav={{ prev: `/insights/reports/month/${shiftMonth(month, -1)}`, next: hasNext ? `/insights/reports/month/${next}` : null, kindLabel: "month" }}
        />
      </div>
    </div>
  );
}

export default function MonthlyReportPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<InsightsSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
