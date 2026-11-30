// Pure sleep rules. No Prisma/React/Next imports.

export type SleepTimes = {
  /** Local date the user woke up on (sleep belongs to the wake date). */
  wakeDate: string;
  /** Local clock minutes (0-1439). */
  bedtimeMinute: number;
  onsetMinute?: number | null;
  wakeMinute: number;
};

/** Minutes relative to local midnight of `wakeDate`; negative = the evening before. */
export type ResolvedSleepMinutes = { bedtime: number; onset: number | null; wake: number };

const DAY = 1440;
const mod = (n: number, m: number) => ((n % m) + m) % m;

/**
 * Places clock times on the timeline around `wakeDate`. A bedtime later on the clock than the
 * wake time belongs to the previous evening (so 23:30 -> 06:00 crosses midnight); onset is the
 * first occurrence of its clock time at or after bedtime.
 */
export function resolveSleepMinutes(t: Omit<SleepTimes, "wakeDate">): ResolvedSleepMinutes {
  const wake = t.wakeMinute;
  const bedtime = t.bedtimeMinute < wake ? t.bedtimeMinute : t.bedtimeMinute - DAY;
  const onset = t.onsetMinute == null ? null : bedtime + mod(t.onsetMinute - t.bedtimeMinute, DAY);
  return { bedtime, onset, wake };
}

/** Duration from (onset ?? bedtime) to wake, in minutes. */
export function sleepDurationMin(bedtimeAt: Date, onsetAt: Date | null, wakeAt: Date): number {
  const start = onsetAt ?? bedtimeAt;
  return Math.round((wakeAt.getTime() - start.getTime()) / 60_000);
}

export type SleepNightLike = {
  durationMin: number;
  /** Local clock minutes (0-1439) of going to bed and waking. */
  bedtimeMinute: number;
  wakeMinute: number;
};

/** Average duration over the nights that exist; missing nights are ignored (never zero). */
export function averageDuration(nights: ReadonlyArray<{ durationMin: number } | null>): { avgMin: number | null; count: number } {
  const present = nights.filter((n): n is { durationMin: number } => n !== null);
  if (present.length === 0) return { avgMin: null, count: 0 };
  const sum = present.reduce((s, n) => s + n.durationMin, 0);
  return { avgMin: Math.round(sum / present.length), count: present.length };
}

/** Clock minute shifted so noon = 0. 23:59 and 00:01 land two minutes apart, not 1438. */
export function minutesFromNoon(clockMinute: number): number {
  return mod(clockMinute - 720, DAY);
}

/** Population standard deviation, in minutes. */
export function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export const MIN_CONSISTENCY_NIGHTS = 3;

export type SleepConsistency = { n: number; bedtimeSdMin: number | null; wakeSdMin: number | null };

/** SD (minutes) of bedtime and wake time, measured around noon so midnight doesn't wrap. */
export function sleepConsistency(nights: ReadonlyArray<SleepNightLike | null>): SleepConsistency {
  const present = nights.filter((n): n is SleepNightLike => n !== null);
  if (present.length < MIN_CONSISTENCY_NIGHTS) return { n: present.length, bedtimeSdMin: null, wakeSdMin: null };
  const bed = stdDev(present.map((n) => minutesFromNoon(n.bedtimeMinute)));
  const wake = stdDev(present.map((n) => minutesFromNoon(n.wakeMinute)));
  return {
    n: present.length,
    bedtimeSdMin: bed === null ? null : Math.round(bed),
    wakeSdMin: wake === null ? null : Math.round(wake),
  };
}

/** Plain-words description of a consistency SD. */
export function describeConsistency(sdMin: number | null): string | null {
  if (sdMin === null) return null;
  if (sdMin <= 20) return "very regular";
  if (sdMin <= 45) return "fairly regular";
  if (sdMin <= 75) return "varies";
  return "irregular";
}

/** Signed difference actual - planned between two clock minutes, in -720..720 (positive = later). */
export function clockDiffMin(actualMinute: number, plannedMinute: number): number {
  const d = mod(actualMinute - plannedMinute + 720, DAY) - 720;
  return d === -720 ? 720 : d;
}

export type PlannedVsActual = { bedtimeDiffMin: number | null; wakeDiffMin: number | null };

export function plannedVsActual(
  actual: { bedtimeMinute: number; wakeMinute: number },
  planned: { bedMinute: number | null; wakeMinute: number | null },
): PlannedVsActual {
  return {
    bedtimeDiffMin: planned.bedMinute == null ? null : clockDiffMin(actual.bedtimeMinute, planned.bedMinute),
    wakeDiffMin: planned.wakeMinute == null ? null : clockDiffMin(actual.wakeMinute, planned.wakeMinute),
  };
}

export type TargetPosition = "below" | "within" | "above";

/** Where a duration sits against the target band; null when no target is set. */
export function durationVsTarget(durationMin: number, minMin: number | null, maxMin: number | null): TargetPosition | null {
  if (minMin == null && maxMin == null) return null;
  if (minMin != null && durationMin < minMin) return "below";
  if (maxMin != null && durationMin > maxMin) return "above";
  return "within";
}

/** "7h 12m" */
export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}m`;
}
