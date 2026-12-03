import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanHeader } from "@/components/pulse/plan/plan-header";
import { recurrenceSummary, resolveWeekStart, toPlanDayView } from "@/components/pulse/plan/plan-logic";
import { PlanWeek } from "@/components/pulse/plan/plan-week";
import { WeekSkeleton } from "@/components/pulse/plan/plan-skeletons";
import { getAppCtx } from "@/lib/get-ctx";
import { isDefaultWorkoutBlock } from "@/components/pulse/today/timeline-workout-model";
import { getPlanForDate, listPausedProgrammes } from "@/modules/training/application/programme";
import { todayIn } from "@/lib/time";
import { getWeek } from "@/modules/day";
import { listTemplates, parseRecurrence } from "@/modules/routine";
import { getWeekStartsOn } from "./data";

export const metadata: Metadata = { title: "Plan", robots: { index: false, follow: false } };
export const unstable_dynamicStaleTime = 60;

type SearchParams = Promise<{ week?: string | string[] }>;

// searchParams and the user's data are read inside <Suspense> so the header streams instantly.
async function WeekContent({ searchParams }: { searchParams: SearchParams }) {
  const [{ week }, ctx] = await Promise.all([searchParams, getAppCtx()]);
  const today = todayIn(ctx.tz);
  const weekStartsOn = await getWeekStartsOn(ctx.userId);
  const weekStart = resolveWeekStart(typeof week === "string" ? week : undefined, today, weekStartsOn);
  const [days, templates, hideLegacy] = await Promise.all([
    getWeek(ctx, weekStart), listTemplates(ctx),
    getPlanForDate(ctx, today).then((active) => active === null ? listPausedProgrammes(ctx).then((paused) => paused.length > 0) : false),
  ]);

  return (
    <div>
      <PlanWeek
        tz={ctx.tz}
        today={today}
        weekStart={weekStart}
        weekStartsOn={weekStartsOn}
        days={days.map((day) => toPlanDayView(hideLegacy && day.localDate >= today ? { ...day, activities: day.activities.filter((block) => !isDefaultWorkoutBlock(block)) } : day))}
        templates={templates
          .filter((t) => t.active)
          .map((t) => ({
            id: t.id,
            name: t.name,
            summary: recurrenceSummary(parseRecurrence(t.recurrence)),
            itemCount: t.items.length,
          }))}
      />
    </div>
  );
}

export default function PlanPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="py-4 md:py-6">
      <PlanHeader title="Plan" description="Your week, and the routines it's built from." tab="week" />
      <Suspense fallback={<WeekSkeleton />}>
        <WeekContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
