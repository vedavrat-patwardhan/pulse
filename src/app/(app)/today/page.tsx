import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { DayNav } from "@/components/pulse/today/day-nav";
import { longDateLabel, weekStartOf } from "@/components/pulse/today/activity-model";
import { TodaySkeleton } from "@/components/pulse/today/today-skeleton";
import { TodayView } from "@/components/pulse/today/today-view";
import { TodayHeader } from "@/components/pulse/today-header";
import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getDay, getWeek } from "@/modules/day";
import { summarizeDay } from "@/modules/day/domain/summary";

export const metadata: Metadata = { title: "Today", robots: { index: false, follow: false } };

type SearchParams = Promise<{ date?: string | string[] }>;

// Auth, the user's timezone and ?date= are all request data: read inside <Suspense>.
async function TodayContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  // Request time, passed down so the greeting is right on the very first paint.
  const serverNow = new Date().getTime();
  const requested = Array.isArray(params.date) ? params.date[0] : params.date;
  const date = isLocalDate(requested) ? requested : today;
  const weekStart = weekStartOf(date);

  const [day, week] = await Promise.all([getDay(ctx, date), getWeek(ctx, weekStart)]);
  // Only days that already have a plan carry a figure; the viewed day is overridden live on the client.
  const weekPct = week.map((d) => (d.plan ? summarizeDay(d.activities, 0).completionPct : null));

  return (
    <div className="motion-fade py-4 md:py-6">
      {date === today ? (
        <TodayHeader tz={ctx.tz} serverNow={serverNow} />
      ) : (
        <PageHeader title={longDateLabel(date)} description={date < today ? "A past day" : "An upcoming day"} />
      )}
      <div className="mt-1">
        <DayNav date={date} today={today} />
      </div>
      <div className="mt-6">
        <TodayView
          date={date}
          today={today}
          tz={ctx.tz}
          activities={day.activities}
          nowMinute={day.nowMinute}
          weekStart={weekStart}
          weekPct={weekPct}
        />
      </div>
    </div>
  );
}

export default function TodayPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TodayContent searchParams={searchParams} />
    </Suspense>
  );
}
