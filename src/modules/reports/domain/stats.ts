import type { TrendWord } from "@/modules/analytics/domain/trend";

// The numbers a report is built from, for one period. Plain data: the statement rules below are pure functions of it.

/** Days that met a target, out of the days with data that had a target. null = no target to compare with. */
export type CountStat = { met: number; of: number } | null;

export type LiftBest = { exerciseId: string; exercise: string; best: number };

export type PeriodStats = {
  from: string;
  /** Last day counted: the end of the period, or today for a period still in progress. */
  to: string;
  /** Days counted (elapsed days of the period). */
  days: number;
  /** Vacation days inside the counted period: inactive, not missed, and left out of the rates below. */
  vacationDays: number;
  adherence: { completed: number; planned: number; pct: number | null; daysCounted: number };
  /** Planned and completed workout activities (gym, run, yoga). */
  workouts: { planned: number; completed: number };
  gymSessions: number;
  run: { runs: number; distanceM: number | null; durationSec: number | null; paceSecPerKm: number | null };
  lifts: LiftBest[];
  protein: { avgG: number | null; days: number; inBand: CountStat; band: { min: number | null; max: number | null } | null };
  kcal: { avg: number | null; days: number; inBand: CountStat };
  water: { avgMl: number | null; days: number; atTarget: CountStat };
  steps: { avg: number | null; days: number; atTarget: CountStat };
  sleep: {
    avgMin: number | null;
    nights: number;
    inBand: CountStat;
    targetMinMin: number | null;
    bedtimeSdMin: number | null;
    wakeSdMin: number | null;
  };
  recovery: { avg: number | null; days: number };
  pain: { days: number; maxIntensity: number | null; area: string | null };
  weight: { days: number; avgKg: number | null; avgPrevWeekKg: number | null; trend: TrendWord };
};

export type MeasurementChange = {
  label: string;
  currentCm: number;
  /** Change since the end of the previous month; null when there was no earlier reading. */
  deltaCm: number | null;
};
