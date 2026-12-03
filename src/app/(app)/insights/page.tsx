import type { Metadata } from "next";
import { Suspense } from "react";
import { InsightsHeader } from "@/components/pulse/insights/insights-header";
import { InsightsSkeleton } from "@/components/pulse/insights/insights-skeleton";
import { InsightsView } from "@/components/pulse/insights/insights-view";
import { InvalidInputError } from "@/lib/errors";
import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { INSIGHT_RANGES, getInsights, isoWeekStart, type InsightRange } from "@/modules/analytics";
import { monthTitle, weekTitle } from "@/modules/reports/domain/periods";

export const metadata: Metadata = { title: "Insights" };
export const unstable_dynamicStaleTime = 60;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// Auth, the timezone and the range in the URL are request data: read inside <Suspense>.
async function InsightsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);

  const requested = first(sp.range);
  const range = (INSIGHT_RANGES as readonly string[]).includes(requested ?? "") ? (requested as InsightRange) : "30d";
  const from = first(sp.from);
  const to = first(sp.to);
  const compare = first(sp.compare) === "1";

  let data;
  try {
    data = await getInsights(ctx, {
      range,
      from: isLocalDate(from) ? from : undefined,
      to: isLocalDate(to) ? to : undefined,
      compare,
    });
  } catch (err) {
    // An unusable custom range (missing, reversed, too long) falls back to the default view.
    if (!(err instanceof InvalidInputError)) throw err;
    data = await getInsights(ctx, { range: "30d", compare });
  }

  const week = isoWeekStart(today);
  const month = today.slice(0, 7);
  return (
    <InsightsView
      data={data}
      reportLinks={{
        week: { href: `/insights/reports/week/${week}`, label: weekTitle(week).split(" · ")[0] as string },
        month: { href: `/insights/reports/month/${month}`, label: monthTitle(month).replace(/ \d{4}$/, "") },
      }}
    />
  );
}

export default function InsightsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="py-4 md:py-6">
      <InsightsHeader title="Insights" description="Trends across your training, habits, body and nutrition." breadcrumbs={[]} />
      <div className="mt-2">
        <Suspense fallback={<InsightsSkeleton />}>
          <InsightsContent searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}
