import { addDays, fromDbDate, isLocalDate, toDbDate, weekdayOf } from "@/lib/local-date";

// Pure calendar helpers for analytics. Everything is "YYYY-MM-DD" local dates; weeks are ISO (Monday start).

const DAY_MS = 86_400_000;

/** Inclusive day count of from..to (0 when to is before from). */
export function daysBetween(from: string, to: string): number {
  const n = Math.round((toDbDate(to).getTime() - toDbDate(from).getTime()) / DAY_MS) + 1;
  return Math.max(0, n);
}

/** Every date from..to inclusive. */
export function dateRange(from: string, to: string): string[] {
  const n = daysBetween(from, to);
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

/** The equal-length period immediately before from..to. */
export function previousPeriod(from: string, to: string): { from: string; to: string; days: number } {
  const days = daysBetween(from, to);
  return { from: addDays(from, -days), to: addDays(from, -1), days };
}

/** Monday of the ISO week containing `date`. */
export function isoWeekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** ISO year and week number of the week starting on `weekStart` (a Monday). */
export function isoWeekNumber(weekStart: string): { year: number; week: number } {
  const thursday = addDays(weekStart, 3);
  const year = Number(thursday.slice(0, 4));
  const dayOfYear = daysBetween(`${year}-01-01`, thursday);
  return { year, week: Math.ceil(dayOfYear / 7) };
}

/** "W48" */
export function isoWeekLabel(weekStart: string): string {
  return `W${isoWeekNumber(weekStart).week}`;
}

/** Monday of every ISO week that overlaps from..to. */
export function weekStartsBetween(from: string, to: string): string[] {
  if (daysBetween(from, to) === 0) return [];
  const out: string[] = [];
  for (let w = isoWeekStart(from); w <= to; w = addDays(w, 7)) out.push(w);
  return out;
}

export function isMonday(date: string): boolean {
  return isLocalDate(date) && weekdayOf(date) === 1;
}

const MONTH_RE = /^(\d{4})-(\d{2})$/;

export function isMonth(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = MONTH_RE.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

/** First and last day of "YYYY-MM". */
export function monthBounds(month: string): { from: string; to: string } {
  if (!isMonth(month)) throw new Error(`Invalid month "${month}", expected YYYY-MM.`);
  const from = `${month}-01`;
  const next = new Date(toDbDate(from));
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { from, to: addDays(fromDbDate(next), -1) };
}

/** "YYYY-MM" shifted by n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}
