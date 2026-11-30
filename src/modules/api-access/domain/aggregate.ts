/** The per-day fields the summary endpoint averages or totals. Structurally a subset of analytics' SummaryDay. */
export type SummaryDayLike = {
  computed: boolean;
  plannedCount: number | null;
  completedCount: number | null;
  skippedCount: number | null;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fibreG: number | null;
  waterMl: number | null;
  sleepMin: number | null;
  steps: number | null;
  trainingMin: number | null;
  trainingVolumeKg: number | null;
  runDistanceM: number | null;
  runDurationSec: number | null;
  checkInAvg: number | null;
  weightKg: number | null;
  painMax: number | null;
  date: string;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function present(days: readonly SummaryDayLike[], pick: (d: SummaryDayLike) => number | null): number[] {
  return days.filter((d) => d.computed).flatMap((d) => {
    const v = pick(d);
    return v === null ? [] : [v];
  });
}

const average = (xs: number[]) => (xs.length === 0 ? null : round1(xs.reduce((a, b) => a + b, 0) / xs.length));
const total = (xs: number[]) => (xs.length === 0 ? null : round1(xs.reduce((a, b) => a + b, 0)));

export type SummaryAggregates = {
  days: number;
  computedDays: number;
  activities: { planned: number | null; completed: number | null; skipped: number | null; completionPct: number | null };
  /** Mean over the days that have a value; null when no day has one (missing is not zero). */
  averages: Record<"kcal" | "proteinG" | "carbsG" | "fatG" | "fibreG" | "waterMl" | "sleepMin" | "steps" | "checkInAvg", number | null>;
  totals: Record<"trainingMin" | "trainingVolumeKg" | "runDistanceM" | "runDurationSec", number | null>;
  /** How many days contributed to each average. */
  daysWithData: Record<"kcal" | "waterMl" | "sleepMin" | "steps" | "checkInAvg" | "weightKg", number>;
  weight: { firstKg: number | null; lastKg: number | null; changeKg: number | null };
  painMax: number | null;
};

/** Range aggregates over daily summaries. Days never computed are ignored, never counted as zero. */
export function aggregateSummaries(days: readonly SummaryDayLike[]): SummaryAggregates {
  const computed = days.filter((d) => d.computed);
  const planned = total(present(days, (d) => d.plannedCount));
  const completed = total(present(days, (d) => d.completedCount));
  const weights = computed.filter((d) => d.weightKg !== null);
  const first = weights[0]?.weightKg ?? null;
  const last = weights[weights.length - 1]?.weightKg ?? null;
  const pains = present(days, (d) => d.painMax);
  const count = (pick: (d: SummaryDayLike) => number | null) => present(days, pick).length;
  return {
    days: days.length,
    computedDays: computed.length,
    activities: {
      planned,
      completed,
      skipped: total(present(days, (d) => d.skippedCount)),
      completionPct: planned && completed !== null ? round1((completed / planned) * 100) : null,
    },
    averages: {
      kcal: average(present(days, (d) => d.kcal)),
      proteinG: average(present(days, (d) => d.proteinG)),
      carbsG: average(present(days, (d) => d.carbsG)),
      fatG: average(present(days, (d) => d.fatG)),
      fibreG: average(present(days, (d) => d.fibreG)),
      waterMl: average(present(days, (d) => d.waterMl)),
      sleepMin: average(present(days, (d) => d.sleepMin)),
      steps: average(present(days, (d) => d.steps)),
      checkInAvg: average(present(days, (d) => d.checkInAvg)),
    },
    totals: {
      trainingMin: total(present(days, (d) => d.trainingMin)),
      trainingVolumeKg: total(present(days, (d) => d.trainingVolumeKg)),
      runDistanceM: total(present(days, (d) => d.runDistanceM)),
      runDurationSec: total(present(days, (d) => d.runDurationSec)),
    },
    daysWithData: {
      kcal: count((d) => d.kcal),
      waterMl: count((d) => d.waterMl),
      sleepMin: count((d) => d.sleepMin),
      steps: count((d) => d.steps),
      checkInAvg: count((d) => d.checkInAvg),
      weightKg: weights.length,
    },
    weight: { firstKg: first, lastKg: last, changeKg: first !== null && last !== null && weights.length > 1 ? round1(last - first) : null },
    painMax: pains.length === 0 ? null : Math.max(...pains),
  };
}
