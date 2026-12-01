import Link from "next/link";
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
import { listWorkoutsForDay } from "@/modules/training/application/sessions";
import { readFlow } from "@/modules/training/domain/flow";
import { WorkoutStartButton } from "@/components/pulse/training/coach-ui";
import { KIND_LABEL, sessionHref } from "@/components/pulse/training/routes";
import { formatDuration } from "@/components/pulse/training/format";
import type { Loaded, TodayExtras } from "@/components/pulse/today/today-model";

export const metadata: Metadata = { title: "Today", robots: { index: false, follow: false } };
// Reuse this page's visited payload briefly in the client router. Server actions still invalidate it.
export const unstable_dynamicStaleTime = 60;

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
  const [params, ctx] = await Promise.all([searchParams, getAppCtx()]);
  const today = todayIn(ctx.tz);
  // Request time, passed down so the greeting is right on the very first paint.
  const serverNow = new Date().getTime();
  const requested = Array.isArray(params.date) ? params.date[0] : params.date;
  const date = isLocalDate(requested) ? requested : today;
  const weekStart = weekStartOf(date);

  const scheduledRequest = getScheduledSession(ctx, date);
  const [day, week, nutrition, checkIn, sleep, steps, pain, training, workouts, scheduled] = await Promise.all([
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
      const [active, scheduled] = await Promise.all([getActiveSession(ctx), scheduledRequest]);
      return {
        active: active ? { id: active.id, kind: active.kind } : null,
        runGuardMessage: scheduled?.runGuard?.message ?? null,
      };
    }),
    settle("workout history", () => listWorkoutsForDay(ctx, date)),
    settle("training schedule", () => scheduledRequest),
  ]);
  const plan = scheduled.ok ? scheduled.data : null;
  const flow = readFlow(plan?.template.prescription);
  const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: ctx.tz });
  const extras: TodayExtras = { nutrition, checkIn, sleep, steps, pain, training };
  // Only days that already have a plan carry a figure; the viewed day is overridden live on the client.
  const weekPct = week.map((d) => (d.plan ? summarizeDay(d.activities, 0, { onVacation: d.onVacation }).completionPct : null));

  return (
    <div className="py-4 md:py-6">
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
      <section className="mt-6 space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby="workouts-heading">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="workouts-heading" className="font-display text-xl">Workouts</h2>
          {date <= today && <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline" href={`/train/coach?date=${date}#log`}>Log workout or water</Link>}
        </div>
        {plan && flow && !plan.session && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-medium">{flow.name}</p><p className="text-sm text-muted-foreground">{plan.summary}</p></div>
            {date === today && <WorkoutStartButton id={plan.template.id} kind={flow.kind} date={date} />}
          </div>
        )}
        {plan?.session?.status === "in_progress" && flow && <Link href={sessionHref(flow.kind, plan.session.id)} className="text-sm font-medium text-primary hover:underline [overflow-wrap:anywhere]">Resume {flow.name}</Link>}
        {workouts.ok && workouts.data.length > 0 && (
          <ul className="divide-y divide-border">
            {workouts.data.map((workout) => (
              <li key={workout.id}>
                <Link href={`/train/history/${workout.id}`} className="block py-2 text-sm hover:underline">
                  <span className="block font-medium [overflow-wrap:anywhere]">{workout.name ?? KIND_LABEL[workout.kind]}</span>
                  <span className="text-muted-foreground">{clock.format(workout.startedAt)}{workout.endedAt ? `–${clock.format(workout.endedAt)}` : ""} · {formatDuration(workout.durationSec)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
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
