"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ActivityRings, type RingDay, type RingGoal } from "@/components/activity-rings";
import { addDays } from "@/lib/local-date";
import type { DaySummary } from "@/modules/day/domain/summary";
import { longDateLabel, type ActivityView } from "./activity-model";

const GOALS: RingGoal[] = [
  { id: "plan", label: "Plan", goal: 100, format: { style: "unit", unit: "percent", maximumFractionDigits: 0 } },
];
const LETTER = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * One real ring in Phase 3: Plan (completed vs countable). `weekPct` holds the stored plan
 * percentage for the seven days from `weekStart`; null where no plan exists. The viewed day
 * always uses the live figure so optimistic changes show immediately.
 */
export function TodayNumbers({
  date,
  today,
  weekStart,
  weekPct,
  summary,
}: {
  date: string;
  today: string;
  weekStart: string;
  weekPct: (number | null)[];
  summary: DaySummary<ActivityView>;
}) {
  const router = useRouter();
  const days = useMemo<RingDay[]>(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const key = addDays(weekStart, i);
        const pct = key === date ? summary.completionPct : (weekPct[i] ?? null);
        const dow = new Date(`${key}T00:00:00Z`).getUTCDay();
        return { key, label: LETTER[dow] ?? "", title: longDateLabel(key), values: [pct] };
      }),
    [date, summary.completionPct, weekPct, weekStart],
  );

  return (
    <section aria-label="Today's numbers" className="space-y-3">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{date === today ? "Today" : "This day"}</h2>
      <ActivityRings
        goals={GOALS}
        days={days}
        value={date}
        onValueChange={(key) => router.push(key === today ? "/today" : `/today?date=${key}`)}
      />
      <p className="text-[13px] text-muted-foreground tabular-nums">
        {summary.completed} done
        {summary.skipped > 0 ? ` · ${summary.skipped} skipped` : ""}
        {summary.pending > 0 ? ` · ${summary.pending} to go` : ""}
      </p>
    </section>
  );
}
