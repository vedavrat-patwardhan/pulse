import { addDays } from "@/lib/local-date";
import { daysBetween, previousPeriod } from "./dates";

// Pure series maths. A day with no data has `value: null` and is never counted as zero.

export type DayValue = { date: string; value: number | null };

export const round = (n: number, dp = 1) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

/** "n of N days with data". */
export function dataCount(series: ReadonlyArray<DayValue>): { n: number; N: number } {
  return { n: series.filter((d) => d.value !== null).length, N: series.length };
}

export function mean(values: ReadonlyArray<number | null>): { avg: number | null; n: number } {
  const present = values.filter((v): v is number => v !== null);
  if (present.length === 0) return { avg: null, n: 0 };
  return { avg: present.reduce((s, v) => s + v, 0) / present.length, n: present.length };
}

export const ROLLING_WINDOW_DAYS = 7;
export const ROLLING_MIN_POINTS = 4;

/**
 * Rolling mean per day over the trailing `windowDays` calendar days, null where fewer than
 * `minPoints` days in that window have data. Works on any (even gappy) series, keyed by date.
 */
export function rollingSeries(
  series: ReadonlyArray<DayValue>,
  windowDays = ROLLING_WINDOW_DAYS,
  minPoints = ROLLING_MIN_POINTS,
): Array<number | null> {
  const byDate = new Map(series.map((d) => [d.date, d.value]));
  return series.map((d) => {
    const vals: number[] = [];
    for (let i = 0; i < windowDays; i++) {
      const v = byDate.get(addDays(d.date, -i));
      if (v !== null && v !== undefined) vals.push(v);
    }
    return vals.length >= minPoints ? round(vals.reduce((s, v) => s + v, 0) / vals.length, 2) : null;
  });
}

export type PeriodStat = { from: string; to: string; days: number; avg: number | null; sum: number | null; n: number };

function periodStat(byDate: Map<string, number | null>, from: string, to: string): PeriodStat {
  const days = daysBetween(from, to);
  const values: Array<number | null> = [];
  for (let i = 0; i < days; i++) values.push(byDate.get(addDays(from, i)) ?? null);
  const { avg, n } = mean(values);
  return {
    from,
    to,
    days,
    avg: avg === null ? null : round(avg, 2),
    sum: n === 0 ? null : round(values.reduce<number>((s, v) => s + (v ?? 0), 0), 2),
    n,
  };
}

export type PeriodComparison = {
  current: PeriodStat;
  previous: PeriodStat;
  /** current.avg - previous.avg; null unless both periods have data. */
  change: number | null;
  changePct: number | null;
};

/** The period from..to against the equal-length period before it. `series` should cover both. */
export function periodComparison(series: ReadonlyArray<DayValue>, from: string, to: string): PeriodComparison {
  const byDate = new Map(series.map((d) => [d.date, d.value]));
  const prev = previousPeriod(from, to);
  const current = periodStat(byDate, from, to);
  const previous = periodStat(byDate, prev.from, prev.to);
  const change = current.avg !== null && previous.avg !== null ? round(current.avg - previous.avg, 2) : null;
  const changePct =
    change !== null && previous.avg !== null && previous.avg !== 0 ? round((change / previous.avg) * 100, 1) : null;
  return { current, previous, change, changePct };
}

/** Restricts a series to from..to. */
export function slice(series: ReadonlyArray<DayValue>, from: string, to: string): DayValue[] {
  return series.filter((d) => d.date >= from && d.date <= to);
}

/** A full daily series from..to using the given sparse values (missing -> null). */
export function fillDays(values: ReadonlyMap<string, number | null>, from: string, to: string): DayValue[] {
  return Array.from({ length: daysBetween(from, to) }, (_, i) => {
    const date = addDays(from, i);
    return { date, value: values.get(date) ?? null };
  });
}

/** The series with the values on `dates` blanked (null), so those days neither count as data nor as misses. */
export function maskDates(series: ReadonlyArray<DayValue>, dates: ReadonlySet<string> | undefined): DayValue[] {
  if (!dates || dates.size === 0) return [...series];
  return series.map((d) => (dates.has(d.date) ? { date: d.date, value: null } : d));
}
