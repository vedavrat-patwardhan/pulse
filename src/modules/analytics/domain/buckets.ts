import { addDays } from "@/lib/local-date";
import { daysBetween, isoWeekLabel, isoWeekStart, weekStartsBetween } from "./dates";
import { round, type DayValue } from "./series";

export type WeekBucket = {
  weekStart: string;
  label: string;
  /** Sum or mean of the days with data in this week (within the range); null with no data. */
  value: number | null;
  /** Days with data, and days of this week that fall inside the range. */
  n: number;
  N: number;
};

/** ISO weeks (Monday start) overlapping from..to, aggregated from a daily series. */
export function weeklyBuckets(
  series: ReadonlyArray<DayValue>,
  from: string,
  to: string,
  mode: "sum" | "avg",
): WeekBucket[] {
  const byWeek = new Map<string, number[]>();
  for (const d of series) {
    if (d.value === null || d.date < from || d.date > to) continue;
    const w = isoWeekStart(d.date);
    byWeek.set(w, [...(byWeek.get(w) ?? []), d.value]);
  }
  return weekStartsBetween(from, to).map((weekStart) => {
    const vals = byWeek.get(weekStart) ?? [];
    const first = weekStart < from ? from : weekStart;
    const lastDay = addDays(weekStart, 6);
    const last = lastDay > to ? to : lastDay;
    const sum = vals.reduce((s, v) => s + v, 0);
    return {
      weekStart,
      label: isoWeekLabel(weekStart),
      value: vals.length === 0 ? null : round(mode === "sum" ? sum : sum / vals.length, 2),
      n: vals.length,
      N: daysBetween(first, last),
    };
  });
}
