import type { Metadata } from "next";
import { Suspense } from "react";
import { loadToday } from "@/components/pulse/today/load-today";
import { TodayScreen } from "@/components/pulse/today/today-screen";
import { TodaySkeleton } from "@/components/pulse/today/today-skeleton";
import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Today", robots: { index: false, follow: false } };
export const unstable_dynamicStaleTime = 60;

type SearchParams = Promise<{ date?: string | string[] }>;

async function TodayContent({ searchParams }: { searchParams: SearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, getAppCtx()]);
  const requested = Array.isArray(params.date) ? params.date[0] : params.date;
  const date = isLocalDate(requested) ? requested : todayIn(ctx.tz);
  return <TodayScreen initial={await loadToday(ctx, date)} />;
}

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayContent searchParams={searchParams} />
    </Suspense>
  );
}
