"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ActivityRings, type RingDay, type RingGoal } from "@/components/activity-rings";
import { addDays } from "@/lib/local-date";
import type { DaySummary } from "@/modules/day/domain/summary";
import { longDateLabel, type ActivityView } from "./activity-model";

const COUNT_FORMAT: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };
const LETTER = ["S", "M", "T", "W", "T", "F", "S"];

/**
 * One real ring in Phase 3: activities done out of those that count. The legend reads "3 / 18"
 * with the percentage beside it, and the line under the ring says it in words ("3 of 18 done").
 * `weekPct` holds the stored plan percentage for the seven days from `weekStart`; null where no
 * plan exists. The viewed day always uses the live figure so optimistic changes show immediately.
 * Other days of the week only carry a percentage, so their small rings are scaled onto this
 * day's goal (the share is what a ring draws; their counts are never shown).
 */
export function TodayNumbers({
  date,
  today,
  weekStart,
  weekPct,
  summary,
  countable,
}: {
  date: string;
  today: string;
  weekStart: string;
  weekPct: (number | null)[];
  summary: DaySummary<ActivityView>;
  /** Activities that count towards the day: everything except skipped and not-yet-started optional ones. */
  countable: number;
}) {
  const router = useRouter();
  // Optional activities not yet started: shown, but not owed.
  const optional = summary.total - summary.skipped - countable;
  const goals = useMemo<RingGoal[]>(
    () => [{ id: "plan", label: "Activities done", goal: Math.max(1, countable), format: COUNT_FORMAT }],
    [countable],
  );
  const days = useMemo<RingDay[]>(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const key = addDays(weekStart, i);
        const pct = weekPct[i] ?? null;
        const value =
          key === date ? (countable > 0 ? summary.completed : null) : pct === null ? null : (pct / 100) * Math.max(1, countable);
        const dow = new Date(`${key}T00:00:00Z`).getUTCDay();
        return { key, label: LETTER[dow] ?? "", title: longDateLabel(key), values: [value] };
      }),
    [countable, date, summary.completed, weekPct, weekStart],
  );

  return (
    <section aria-label="Today's numbers" className="space-y-3">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{date === today ? "Today" : "This day"}</h2>
      <ActivityRings
        goals={goals}
        days={days}
        value={date}
        onValueChange={(key) => router.push(key === today ? "/today" : `/today?date=${key}`)}
      />
      <p className="text-[13px] text-muted-foreground tabular-nums">
        {countable > 0 ? `${summary.completed} of ${countable} done` : "Nothing counted yet"}
        {summary.skipped > 0 ? ` · ${summary.skipped} skipped` : ""}
        {optional > 0 ? ` · ${optional} optional` : ""}
      </p>
    </section>
  );
}
