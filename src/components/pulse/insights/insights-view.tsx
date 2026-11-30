"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/skeleton";
import type { InsightsData } from "@/modules/analytics";
import { dayMonth } from "../me/date-label";
import { RangeBar, rangeQuery, type RangeState } from "./range-bar";

// The chart-heavy sections load on demand so the route's first paint stays light.
function SectionSkeleton() {
  return (
    <div role="status" aria-label="Loading charts" className="space-y-3">
      <Skeleton width={120} height={22} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton shape="block" height={260} />
        <Skeleton shape="block" height={260} />
      </div>
    </div>
  );
}
const BodySection = dynamic(() => import("./sections").then((m) => m.BodySection), { ssr: false, loading: () => <SectionSkeleton /> });
const TrainingSection = dynamic(() => import("./sections").then((m) => m.TrainingSection), { ssr: false, loading: () => <SectionSkeleton /> });
const HabitsSection = dynamic(() => import("./sections").then((m) => m.HabitsSection), { ssr: false, loading: () => <SectionSkeleton /> });
const NutritionSection = dynamic(() => import("./sections").then((m) => m.NutritionSection), { ssr: false, loading: () => <SectionSkeleton /> });

export function InsightsView({
  data,
  reportLinks,
}: {
  data: InsightsData;
  reportLinks: { week: { href: string; label: string }; month: { href: string; label: string } };
}) {
  const router = useRouter();
  const state: RangeState = { range: data.range.key, from: data.range.from, to: data.range.to, compare: data.compare !== null };
  const query = rangeQuery(state, false);
  const setCompare = (on: boolean) => router.push(`/insights${rangeQuery({ ...state, compare: on }, true)}`, { scroll: false });

  return (
    <div>
      <RangeBar state={state} today={data.range.today} />
      <div className="mt-4 rounded-[12px] border border-border bg-card px-4 py-3">
        <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">This period</p>
        <p className="mt-1 text-[15px] tabular-nums">{data.sentence}</p>
        <p className="mt-1 text-[12.5px] text-muted-foreground">
          {dayMonth(data.range.from)} – {dayMonth(data.range.to)} · {data.range.days} {data.range.days === 1 ? "day" : "days"}
          {data.compare ? ` · compared with ${dayMonth(data.compare.from)} – ${dayMonth(data.compare.to)}` : ""}
        </p>
      </div>

      <div className="mt-6 space-y-10">
        <BodySection data={data} query={query} />
        <TrainingSection data={data} onCompareChange={setCompare} />
        <HabitsSection data={data} query={query} />
        <NutritionSection data={data} query={query} />
      </div>

      <nav aria-label="More insights" className="mt-10 flex flex-wrap gap-2 border-t border-border pt-4 text-[14px] font-medium text-primary">
        <Link href={reportLinks.week.href} className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">
          Reports ▸ {reportLinks.week.label}
        </Link>
        <Link href={reportLinks.month.href} className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">
          {reportLinks.month.label}
        </Link>
        <Link href="/insights/reports" className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">
          All reports
        </Link>
        <Link href="/insights/assessments" className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">
          Fitness assessments
        </Link>
      </nav>
    </div>
  );
}
