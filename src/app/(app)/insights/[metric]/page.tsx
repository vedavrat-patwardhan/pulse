import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DetailRangeBar } from "@/components/pulse/insights/detail-range-bar";
import { DETAIL_RANGES, type DetailRange } from "@/components/pulse/insights/detail-ranges";
import { DetailChart } from "@/components/pulse/insights/detail-chart";
import { EntriesTable } from "@/components/pulse/insights/entries-table";
import { dataLine, trendText } from "@/components/pulse/insights/format";
import { InsightsHeader } from "@/components/pulse/insights/insights-header";
import { InsightsSkeleton } from "@/components/pulse/insights/insights-skeleton";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { METRIC_META, getMetricDetail, isInsightMetric } from "@/modules/analytics";

export const metadata: Metadata = { title: "Insight" };

type Params = Promise<{ metric: string }>;
type SearchParams = Promise<{ range?: string | string[] }>;

async function Content({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ metric }, sp] = await Promise.all([params, searchParams]);
  if (!isInsightMetric(metric)) notFound();
  const ctx = await getAppCtx();
  const requested = Array.isArray(sp.range) ? sp.range[0] : sp.range;
  const range: DetailRange = DETAIL_RANGES.some((r) => r.value === requested) ? (requested as DetailRange) : "30d";
  const days = DETAIL_RANGES.find((r) => r.value === range)?.days ?? 30;
  const today = todayIn(ctx.tz);
  const detail = await getMetricDetail(ctx, { metric, from: addDays(today, -(days - 1)), to: today });
  const meta = METRIC_META[metric];
  const b = detail.block;

  return (
    <div className="py-4 md:py-6">
      <InsightsHeader title={meta.label} description={`${dataLine(b.n, b.N)} · ${trendText(b.trend)}`} />
      <div className="mt-4 space-y-6">
        <DetailRangeBar metric={metric} range={range} />
        <DetailChart
          block={b}
          note={b.hit && b.hit.of > 0 ? `On target on ${b.hit.hit} of ${b.hit.of} days with data and a target.` : undefined}
        />
        <section aria-labelledby="entries-h" className="space-y-2">
          <h2 id="entries-h" className="font-display text-[20px]">Entries</h2>
          <EntriesTable metric={metric} unit={b.unit} dp={b.dp} entries={detail.entries} editLabel={detail.editLabel} />
        </section>
      </div>
    </div>
  );
}

export default function MetricPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<InsightsSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
