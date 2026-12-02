import type { Metadata } from "next";
import { Suspense } from "react";
import { loadToday } from "@/components/pulse/today/load-today";
import { TodayScreen } from "@/components/pulse/today/today-screen";
import { TodaySkeleton } from "@/components/pulse/today/today-skeleton";
import { weekStartOf } from "@/components/pulse/today/activity-model";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays, isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getWeek } from "@/modules/day";

export const metadata: Metadata = { title: "Today", robots: { index: false, follow: false } };
export const unstable_dynamicStaleTime = 60;

type SearchParams = Promise<{ date?: string | string[] }>;

async function TodayContent({ searchParams }: { searchParams: SearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, getAppCtx()]);
  const requested = Array.isArray(params.date) ? params.date[0] : params.date;
  const today = todayIn(ctx.tz);
  const date = isLocalDate(requested) ? requested : today;
  const weekStart = weekStartOf(date);
  const week = getWeek(ctx, weekStart);
  const initial = loadToday(ctx, date, week);
  const tomorrow = addDays(today, 1);
  const prefetched = date === today
    ? { date: tomorrow, payload: loadToday(ctx, tomorrow, weekStartOf(tomorrow) === weekStart ? week : undefined).catch(() => null) }
    : undefined;
  return <TodayScreen initial={await initial} prefetched={prefetched} />;
}

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayContent searchParams={searchParams} />
    </Suspense>
  );
}
