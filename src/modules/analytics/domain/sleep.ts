import { averageDuration, sleepConsistency, type SleepConsistency } from "@/modules/sleep/domain/sleep";

export type SleepNightStat = { durationMin: number; bedtimeMinute: number; wakeMinute: number };

export type SleepSummary = { nights: number; avgMin: number | null; consistency: SleepConsistency };

/** Average duration and bed/wake regularity over the nights that exist (missing nights are ignored). */
export function sleepSummary(nights: ReadonlyArray<SleepNightStat>): SleepSummary {
  const { avgMin, count } = averageDuration(nights);
  return { nights: count, avgMin, consistency: sleepConsistency(nights) };
}
