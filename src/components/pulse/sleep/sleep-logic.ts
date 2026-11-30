import type { SleepRange } from "@/modules/sleep";
import type { PlannedVsActual, SleepConsistency, TargetPosition } from "@/modules/sleep/domain/sleep";
import { describeConsistency, formatDuration } from "@/modules/sleep/domain/sleep";
import { dayMonth, shortDate, weekdayShort } from "../me/date-label";

// Pure view logic for the Sleep screen (no React, no Next, no database).

export type SleepDay = SleepRange["days"][number];
export type RangeDays = 7 | 30 | 90;

export const RANGE_OPTIONS = [
  { value: "7", label: "7d" },
  { value: "30", label: "30d" },
  { value: "90", label: "90d" },
] as const;

/** The last `n` calendar days of an ascending day list. */
export const lastDays = <T,>(days: readonly T[], n: number): T[] => days.slice(Math.max(0, days.length - n));

/** "7h 30m–8h", "at least 7h", "up to 8h" or null when no target is set. */
export function formatBand(minMin: number | null, maxMin: number | null): string | null {
  if (minMin != null && maxMin != null) return `${formatDuration(minMin)}–${formatDuration(maxMin)}`;
  if (minMin != null) return `at least ${formatDuration(minMin)}`;
  if (maxMin != null) return `up to ${formatDuration(maxMin)}`;
  return null;
}

/** "50 min" under an hour, "1h 05m" above (the domain formatter would say "0h 50m"). */
const gapLabel = (min: number) => (min < 60 ? `${min} min` : formatDuration(min));

/** Plain words for where a night sits against the target band. */
export function targetVerdict(
  durationMin: number,
  position: TargetPosition | null,
  minMin: number | null,
  maxMin: number | null,
): { text: string; good: boolean } | null {
  if (position === null) return null;
  if (position === "within") return { text: "Within your target", good: true };
  if (position === "below" && minMin != null) return { text: `${gapLabel(minMin - durationMin)} under target`, good: false };
  if (position === "above" && maxMin != null) return { text: `${gapLabel(durationMin - maxMin)} over target`, good: false };
  return null;
}

export function awakeningsLabel(n: number | null): string | null {
  if (n === null) return null;
  if (n === 0) return "No awakenings";
  return n === 1 ? "1 awakening" : `${n} awakenings`;
}

const minutesWord = (n: number) => `${n} min`;

/** "Bed 15 min later than planned · woke 5 min earlier", or null when nothing is planned. */
export function plannedLine(p: PlannedVsActual | null): string | null {
  if (!p) return null;
  const part = (diff: number | null, noun: string, later: string, earlier: string) => {
    if (diff === null) return null;
    if (Math.abs(diff) < 5) return `${noun} on plan`;
    return `${noun} ${minutesWord(Math.abs(diff))} ${diff > 0 ? later : earlier}`;
  };
  const bed = part(p.bedtimeDiffMin, "Bed", "later than planned", "earlier than planned");
  const wake = part(p.wakeDiffMin, "woke", "later than planned", "earlier than planned");
  const parts = [bed, wake].filter((s): s is string => s !== null);
  return parts.length === 0 ? null : parts.join(" · ");
}

/** "Bedtime varies about ±18 min (fairly regular)". */
export function consistencyLine(noun: "Bedtime" | "Wake time", sdMin: number | null): string | null {
  const word = describeConsistency(sdMin);
  return sdMin === null || word === null ? null : `${noun} varies about ±${sdMin} min (${word})`;
}

export function consistencyLines(c: SleepConsistency): { bed: string; wake: string } | null {
  const bed = consistencyLine("Bedtime", c.bedtimeSdMin);
  const wake = consistencyLine("Wake time", c.wakeSdMin);
  return bed && wake ? { bed, wake } : null;
}

export function averageLine(avgMin: number | null, nights: number): string {
  if (avgMin === null) return "No nights logged in this range";
  return `Average ${formatDuration(avgMin)} · ${nights} ${nights === 1 ? "night" : "nights"} logged`;
}

export type ChartPoint = {
  date: string;
  /** Axis label. */
  tick: string;
  /** Tooltip heading. */
  full: string;
  /** Hours slept, null where nothing was logged (a gap, never zero). */
  hours: number | null;
  minutes: number | null;
  position: TargetPosition | null;
};

export function chartPoints(days: readonly SleepDay[], range: RangeDays): ChartPoint[] {
  return days.map((d) => ({
    date: d.date,
    tick: range === 7 ? weekdayShort(d.date) : dayMonth(d.date),
    full: shortDate(d.date),
    hours: d.night ? Math.round((d.night.durationMin / 60) * 100) / 100 : null,
    minutes: d.night?.durationMin ?? null,
    position: d.vsTarget,
  }));
}

/** Tonight's counterpart: today's night if logged, else the most recent logged night in `days`. */
export function pickLastNight(days: readonly SleepDay[], today: string): { day: SleepDay; isToday: boolean } | null {
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (day?.night) return { day, isToday: day.date === today };
  }
  return null;
}
