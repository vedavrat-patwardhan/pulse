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
import { getNutritionDay } from "@/modules/nutrition";
import { getCheckIn, getPainWarnings } from "@/modules/recovery";
import { getSleepRange } from "@/modules/sleep";
import { getStepsRange } from "@/modules/steps";
import { getActiveSession, getScheduledSession } from "@/modules/training";
import type { Loaded, TodayExtras } from "@/components/pulse/today/today-model";

export const metadata: Metadata = { title: "Today", robots: { index: false, follow: false } };

type SearchParams = Promise<{ date?: string | string[] }>;

/** One piece of Today failing must not take the page down: it becomes `{ ok: false }` and a calm inline note. */
async function settle<T>(label: string, work: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (err) {
    // Server-side only; the user sees a calm inline note instead.
    console.error(`[today] failed to load ${label}:`, err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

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

  const [day, week, nutrition, checkIn, sleep, steps, pain, training] = await Promise.all([
    getDay(ctx, date),
    getWeek(ctx, weekStart),
    settle("nutrition", async () => {
      const n = await getNutritionDay(ctx, { localDate: date });
      return {
        meals: n.meals.map((m) => ({
          type: m.type,
          mealId: m.mealId,
          kcal: m.totals.kcal,
          proteinG: m.totals.proteinG,
          entries: m.entries.length,
        })),
        kcal: n.totals.kcal,
        kcalTarget: n.targets.kcalTarget,
        proteinG: n.totals.proteinG,
        proteinMinG: n.targets.proteinMinG,
        proteinMaxG: n.targets.proteinMaxG,
        waterTargetMl: n.water.targetMl,
        waterLogs: n.water.logs,
      };
    }),
    settle("check-in", () => getCheckIn(ctx, date)),
    // Sleep belongs to the day you woke up: the viewed date is the wake date.
    settle("sleep", async () => {
      const r = await getSleepRange(ctx, { from: date, to: date });
      return { night: r.days[0]?.night ?? null, targets: r.targets };
    }),
    settle("steps", async () => {
      const r = await getStepsRange(ctx, { from: date, to: date });
      return { day: r.days[0] ?? null, target: r.target };
    }),
    settle("pain warnings", () => getPainWarnings(ctx)),
    settle("training", async () => {
      const [active, scheduled] = await Promise.all([getActiveSession(ctx), getScheduledSession(ctx, date)]);
      return {
        active: active ? { id: active.id, kind: active.kind } : null,
        runGuardMessage: scheduled?.runGuard?.message ?? null,
      };
    }),
  ]);
  const extras: TodayExtras = { nutrition, checkIn, sleep, steps, pain, training };
  // Only days that already have a plan carry a figure; the viewed day is overridden live on the client.
  const weekPct = week.map((d) => (d.plan ? summarizeDay(d.activities, 0, { onVacation: d.onVacation }).completionPct : null));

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
          extras={extras}
          vacation={day.vacation}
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
