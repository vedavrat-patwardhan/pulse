import { adherence } from "@/modules/analytics/domain/adherence";
import { atLeast, hitRate, kcalBand, type Band } from "@/modules/analytics/domain/bands";
import { daysBetween } from "@/modules/analytics/domain/dates";
import { runTotals, type RunRecord } from "@/modules/analytics/domain/running";
import { maskDates, mean, rollingSeries, round, slice, type DayValue } from "@/modules/analytics/domain/series";
import { sleepSummary, type SleepNightStat } from "@/modules/analytics/domain/sleep";
import { bestE1rmByExercise, type SetRecord } from "@/modules/analytics/domain/strength";
import type { TargetSnapshot } from "@/modules/analytics/domain/targets";
import { trendLabel } from "@/modules/analytics/domain/trend";
import { addDays } from "@/lib/local-date";
import type { CountStat, PeriodStats } from "./stats";

export type DayFacts = {
  date: string;
  plannedCount: number | null;
  completedCount: number | null;
  skippedCount: number | null;
  proteinG: number | null;
  kcal: number | null;
  waterMl: number | null;
  sleepMin: number | null;
  steps: number | null;
};

export type PeriodInputs = {
  from: string;
  /** Last day counted (the period's end, or today when it is still running). */
  to: string;
  today: string;
  /** Summary days for from..to. */
  days: ReadonlyArray<DayFacts>;
  /** Daily weight (kg) over a window ending at `to`, wide enough for the 14-day trend gate. */
  weightSeries: ReadonlyArray<DayValue>;
  sessions: ReadonlyArray<{ date: string; kind: string }>;
  runs: ReadonlyArray<RunRecord>;
  sets: ReadonlyArray<SetRecord>;
  workouts: ReadonlyArray<{ date: string; status: string; isOptional: boolean }>;
  nights: ReadonlyArray<SleepNightStat>;
  recoveryScores: ReadonlyArray<number>;
  pain: ReadonlyArray<{ date: string; area: string; intensity: number }>;
  targetsOn: (date: string) => TargetSnapshot;
  /** Vacation dates (any range): inactive days, left out of adherence, workouts, hit rates and trend gating. */
  vacationDates?: ReadonlySet<string>;
};

const toCount = (h: { hit: number; of: number }): CountStat => (h.of > 0 ? { met: h.hit, of: h.of } : null);
const series = (days: ReadonlyArray<DayFacts>, pick: (d: DayFacts) => number | null): DayValue[] =>
  days.map((d) => ({ date: d.date, value: pick(d) }));

/** Everything one period's report needs, from plain arrays. Missing data stays null; nothing is counted as zero. */
export function computePeriodStats(i: PeriodInputs): PeriodStats {
  const protein = series(i.days, (d) => d.proteinG);
  const kcal = series(i.days, (d) => d.kcal);
  const water = series(i.days, (d) => d.waterMl);
  const steps = series(i.days, (d) => d.steps);
  const sleep = series(i.days, (d) => d.sleepMin);
  const count = (s: DayValue[]) => s.filter((d) => d.value !== null).length;

  const proteinBand = (d: string): Band | null => {
    const t = i.targetsOn(d);
    return t.proteinMinG !== null || t.proteinMaxG !== null ? { min: t.proteinMinG, max: t.proteinMaxG } : null;
  };
  const sleepBand = (d: string): Band | null => {
    const t = i.targetsOn(d);
    return t.sleepTargetMinMin !== null || t.sleepTargetMaxMin !== null ? { min: t.sleepTargetMinMin, max: t.sleepTargetMaxMin } : null;
  };

  const vac = i.vacationDates;
  const vacationDays = i.days.filter((d) => vac?.has(d.date)).length;

  const planDays = i.days.map((d) => ({ date: d.date, planned: d.plannedCount, completed: d.completedCount, skipped: d.skippedCount }));
  const adh = adherence(planDays, i.today, vac);

  // Workouts on finished days only (today is not over yet). Optional ones count once started or decided.
  const workoutDays = i.workouts.filter((w) => w.date < i.today && !vac?.has(w.date) && w.date >= i.from && w.date <= i.to && !(w.isOptional && w.status === "upcoming"));
  const runs = runTotals(i.runs);

  const sleepStats = sleepSummary(i.nights);
  const sleepAvg = mean(sleep.map((d) => d.value));

  const painDays = new Set(i.pain.map((p) => p.date));
  const worstPain = i.pain.reduce<{ area: string; intensity: number } | null>((m, p) => (m === null || p.intensity > m.intensity ? { area: p.area, intensity: p.intensity } : m), null);

  const recAvg = mean(i.recoveryScores);

  const weightWindow = slice(i.weightSeries, addDays(i.to, -27), i.to);
  const rolling = rollingSeries(weightWindow);
  const lastIdx = weightWindow.length - 1;
  const weekAgoIdx = weightWindow.findIndex((d) => d.date === addDays(i.to, -7));

  return {
    from: i.from,
    to: i.to,
    days: daysBetween(i.from, i.to),
    vacationDays,
    adherence: { completed: adh.completed, planned: adh.planned, pct: adh.pct, daysCounted: adh.daysCounted },
    workouts: { planned: workoutDays.length, completed: workoutDays.filter((w) => w.status === "completed").length },
    gymSessions: i.sessions.filter((s) => s.kind === "gym").length,
    run: { runs: runs.runs, distanceM: runs.distanceM, durationSec: runs.durationSec, paceSecPerKm: runs.paceSecPerKm },
    lifts: [...bestE1rmByExercise(i.sets)]
      .map(([exerciseId, v]) => ({ exerciseId, exercise: v.exercise, best: v.best }))
      .sort((a, b) => b.best - a.best),
    protein: {
      avgG: mean(protein.map((d) => d.value)).avg,
      days: count(protein),
      inBand: toCount(hitRate(protein, proteinBand, vac)),
      band: proteinBand(i.to),
    },
    kcal: { avg: mean(kcal.map((d) => d.value)).avg, days: count(kcal), inBand: toCount(hitRate(kcal, (d) => kcalBand(i.targetsOn(d).kcalTarget), vac)) },
    water: { avgMl: mean(water.map((d) => d.value)).avg, days: count(water), atTarget: toCount(hitRate(water, (d) => atLeast(i.targetsOn(d).waterTargetMl), vac)) },
    steps: { avg: mean(steps.map((d) => d.value)).avg, days: count(steps), atTarget: toCount(hitRate(steps, (d) => atLeast(i.targetsOn(d).stepsTarget), vac)) },
    sleep: {
      avgMin: sleepAvg.avg === null ? null : Math.round(sleepAvg.avg),
      nights: sleepAvg.n,
      inBand: toCount(hitRate(sleep, sleepBand, vac)),
      targetMinMin: i.targetsOn(i.to).sleepTargetMinMin,
      bedtimeSdMin: sleepStats.consistency.bedtimeSdMin,
      wakeSdMin: sleepStats.consistency.wakeSdMin,
    },
    recovery: { avg: recAvg.avg === null ? null : round(recAvg.avg, 1), days: recAvg.n },
    pain: { days: painDays.size, maxIntensity: worstPain?.intensity ?? null, area: worstPain?.area ?? null },
    weight: {
      days: count(weightWindow),
      avgKg: weightWindow.length > 0 ? (rolling[lastIdx] ?? null) : null,
      avgPrevWeekKg: weekAgoIdx >= 0 ? (rolling[weekAgoIdx] ?? null) : null,
      trend: trendLabel(maskDates(weightWindow, vac), "weight"),
    },
  };
}
