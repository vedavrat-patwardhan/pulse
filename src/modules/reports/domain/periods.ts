import { addDays } from "@/lib/local-date";
import { isoWeekNumber, isoWeekStart, monthBounds, shiftMonth } from "@/modules/analytics/domain/dates";

const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const dayMonth = (date: string) => `${Number(date.slice(8, 10))} ${SHORT[Number(date.slice(5, 7)) - 1]}`;

export function monthTitle(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

/** "Week 48 · 24 Nov – 30 Nov" */
export function weekTitle(weekStart: string): string {
  const { week } = isoWeekNumber(weekStart);
  return `Week ${week} · ${dayMonth(weekStart)} – ${dayMonth(addDays(weekStart, 6))}`;
}

/** Week starts, newest first, beginning with the week containing `today`. */
export function recentWeeks(today: string, count: number): string[] {
  const start = isoWeekStart(today);
  return Array.from({ length: count }, (_, i) => addDays(start, -7 * i));
}

/** "YYYY-MM" values, newest first, beginning with the month containing `today`. */
export function recentMonths(today: string, count: number): string[] {
  const current = today.slice(0, 7);
  return Array.from({ length: count }, (_, i) => shiftMonth(current, -i));
}

/** The comparison period for a report: the previous week or calendar month, cut to the same number of elapsed days. */
export function comparisonPeriod(
  kind: "week" | "month",
  key: string,
  elapsedDays: number,
): { from: string; to: string } {
  if (kind === "week") {
    const from = addDays(key, -7);
    return { from, to: addDays(from, elapsedDays - 1) };
  }
  const prev = monthBounds(shiftMonth(key, -1));
  const prevLast = addDays(prev.from, elapsedDays - 1);
  return { from: prev.from, to: prevLast > prev.to ? prev.to : prevLast };
}
