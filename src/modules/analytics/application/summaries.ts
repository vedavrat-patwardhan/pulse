import type { DailySummary, Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import { addDays, fromDbDate, toDbDate } from "@/lib/local-date";
import { durationMinutes, localDayBounds, todayIn } from "@/lib/time";
import { checkInAverage } from "@/modules/recovery/domain/checkin";
import { preferredSteps } from "@/modules/steps/domain/steps";
import { dateRange, daysBetween } from "../domain/dates";
import { round } from "../domain/series";
import {
  MAX_RANGE_DAYS,
  recomputeSchema,
  summariesSchema,
  type RecomputeInput,
  type SummariesInput,
} from "../schemas";
import {
  activityCounts,
  checkInRows,
  completedSessions,
  findSummaryRows,
  metricRows,
  nutritionTotals,
  painMaxByDay,
  sleepRows,
  stepRows,
  trainingVolumeByDay,
  waterByDay,
} from "../infrastructure/analytics-repository";

/** A summary rows older than this is recomputed when read. Today and yesterday are always recomputed. */
export const SUMMARY_STALE_MS = 5 * 60_000;

/**
 * One day of derived aggregates. `null` means "no data", never zero. The three counts are the exception
 * only on stored rows: a day with no plan stores 0 / 0 / 0 (the columns are not nullable), which readers
 * must treat as "nothing countable". A placeholder for a date that was never computed has every field null
 * and `computed: false`.
 */
export type SummaryDay = {
  date: string;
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
  computedAt: string | null;
};

type SummaryFields = Omit<SummaryDay, "date" | "computed" | "computedAt">;
type ComputedFields = Omit<SummaryFields, "plannedCount" | "completedCount" | "skippedCount"> & {
  plannedCount: number;
  completedCount: number;
  skippedCount: number;
};

const SUMMARY_NULLS: SummaryFields = {
  plannedCount: null, completedCount: null, skippedCount: null, kcal: null, proteinG: null, carbsG: null, fatG: null,
  fibreG: null, waterMl: null, sleepMin: null, steps: null, trainingMin: null, trainingVolumeKg: null,
  runDistanceM: null, runDurationSec: null, checkInAvg: null, weightKg: null, painMax: null,
};

function placeholder(date: string): SummaryDay {
  return { date, computed: false, ...SUMMARY_NULLS, computedAt: null };
}

function toSummaryDay(r: DailySummary): SummaryDay {
  return {
    date: fromDbDate(r.localDate),
    computed: true,
    plannedCount: r.plannedCount,
    completedCount: r.completedCount,
    skippedCount: r.skippedCount,
    kcal: r.kcal,
    proteinG: r.proteinG,
    carbsG: r.carbsG,
    fatG: r.fatG,
    fibreG: r.fibreG,
    waterMl: r.waterMl,
    sleepMin: r.sleepMin,
    steps: r.steps,
    trainingMin: r.trainingMin,
    trainingVolumeKg: r.trainingVolumeKg,
    runDistanceM: r.runDistanceM,
    runDurationSec: r.runDurationSec,
    checkInAvg: r.checkInAvg,
    weightKg: r.weightKg,
    painMax: r.painMax,
    computedAt: r.computedAt.toISOString(),
  };
}

function assertRange(from: string, to: string) {
  const days = daysBetween(from, to);
  if (days === 0) throw new InvalidInputError("The range end is before its start.");
  if (days > MAX_RANGE_DAYS) throw new InvalidInputError(`That range is too long (at most ${MAX_RANGE_DAYS} days).`);
  return days;
}

const add = (map: Map<string, number>, key: string, v: number) => map.set(key, (map.get(key) ?? 0) + v);

/**
 * Recomputes DailySummary for every local date in from..to (one row per date, including days with no data,
 * whose fields stay null). One query per source, then the rows for the range are replaced in a transaction.
 *
 * Rules: kcal/protein/carbs/fat from live meal entries (fibre null when no entry recorded it); water = sum of live
 * logs; sleepMin of the night waking that day; steps from the preferred source; trainingMin = active minutes of
 * completed sessions; trainingVolumeKg = kg x reps of loaded non-warm-up sets of completed sessions; run fields from
 * completed runs that recorded them; checkInAvg = mean of the answered scales; weightKg = mean of that day's weigh-ins;
 * painMax = highest pain intensity logged. plannedCount/completedCount/skippedCount follow the rule on {@link SummaryDay}.
 */
export async function recomputeSummaries(ctx: Ctx, raw: RecomputeInput): Promise<SummaryDay[]> {
  const { from, to } = recomputeSchema.parse(raw);
  assertRange(from, to);
  const userId = ctx.userId;
  const start = localDayBounds(from, ctx.tz).start;
  const end = localDayBounds(to, ctx.tz).end;
  const dateOf = (d: Date) => todayIn(ctx.tz, d);

  const [activities, nutrition, volumes, water, sleep, steps, checkIns, pain, sessions, weights] = await Promise.all([
    activityCounts(userId, from, to),
    nutritionTotals(userId, from, to),
    trainingVolumeByDay(userId, from, to),
    waterByDay(userId, from, to),
    sleepRows(userId, from, to),
    stepRows(userId, from, to),
    checkInRows(userId, from, to),
    painMaxByDay(userId, from, to),
    completedSessions(userId, from, to),
    metricRows(userId, ["weight"], start, end),
  ]);

  const activityBy = new Map(activities.map((r) => [r.d, r]));
  const nutritionBy = new Map(nutrition.map((r) => [r.d, r]));
  const volumeBy = new Map(volumes.map((r) => [r.d, r.volume]));
  const sleepBy = new Map(sleep.map((r) => [fromDbDate(r.wakeDate), r.durationMin]));

  const stepsByDate = new Map<string, Array<{ source: string; steps: number }>>();
  for (const r of steps) {
    const k = fromDbDate(r.localDate);
    stepsByDate.set(k, [...(stepsByDate.get(k) ?? []), { source: r.source, steps: r.steps }]);
  }
  const checkInBy = new Map(checkIns.map((r) => [fromDbDate(r.localDate), checkInAverage(r)]));

  const trainingMin = new Map<string, number>();
  const runDist = new Map<string, number>();
  const runDur = new Map<string, number>();
  for (const s of sessions) {
    const date = fromDbDate(s.localDate);
    const minutes = s.endedAt ? durationMinutes(s.startedAt, s.endedAt, s.pausedMs) : s.durationSec ? Math.round(s.durationSec / 60) : null;
    if (minutes !== null) add(trainingMin, date, minutes);
    if (s.kind === "run") {
      if (s.distanceM !== null && s.distanceM > 0) add(runDist, date, s.distanceM);
      if (s.durationSec !== null && s.durationSec > 0) add(runDur, date, s.durationSec);
    }
  }

  const weightsBy = new Map<string, number[]>();
  for (const w of weights) {
    const k = dateOf(w.measuredAt);
    weightsBy.set(k, [...(weightsBy.get(k) ?? []), w.value]);
  }

  const computedAt = new Date();
  const days = dateRange(from, to).map((date) => {
    const a = activityBy.get(date);
    const n = nutritionBy.get(date);
    const w = weightsBy.get(date);
    const stepPick = preferredSteps(stepsByDate.get(date) ?? []);
    const fields: ComputedFields = {
      plannedCount: a?.planned ?? 0,
      completedCount: a?.completed ?? 0,
      skippedCount: a?.skipped ?? 0,
      kcal: n ? round(n.kcal, 1) : null,
      proteinG: n ? round(n.protein_g, 1) : null,
      carbsG: n ? round(n.carbs_g, 1) : null,
      fatG: n ? round(n.fat_g, 1) : null,
      fibreG: n?.fibre_g != null ? round(n.fibre_g, 1) : null,
      waterMl: water.get(date) ?? null,
      sleepMin: sleepBy.get(date) ?? null,
      steps: stepPick?.steps ?? null,
      trainingMin: trainingMin.get(date) ?? null,
      trainingVolumeKg: volumeBy.has(date) ? round(volumeBy.get(date) as number, 1) : null,
      runDistanceM: runDist.get(date) ?? null,
      runDurationSec: runDur.get(date) ?? null,
      checkInAvg: checkInBy.get(date) ?? null,
      weightKg: w && w.length ? round(w.reduce((s, v) => s + v, 0) / w.length, 2) : null,
      painMax: pain.get(date) ?? null,
    };
    return { date, fields };
  });
  const rows: Prisma.DailySummaryCreateManyInput[] = days.map(({ date, fields }) => ({
    userId,
    localDate: toDbDate(date),
    ...fields,
    computedAt,
  }));

  await db.$transaction(
    async (tx) => {
      await tx.dailySummary.deleteMany({ where: { userId, localDate: { gte: toDbDate(from), lte: toDbDate(to) } } });
      // skipDuplicates: a concurrent recompute that won the race already wrote equivalent rows.
      await tx.dailySummary.createMany({ data: rows, skipDuplicates: true });
    },
    { timeout: 20_000, maxWait: 10_000 },
  );

  return days.map(({ date, fields }) => ({ date, computed: true, ...fields, computedAt: computedAt.toISOString() }));
}

/**
 * The summaries for every date in from..to (at most 400 days), oldest first. Days that were never computed come
 * back as all-null placeholders. Before reading, stale days up to today are recomputed: those with no row,
 * computed over 5 minutes ago, or that are today/yesterday; `refresh` recomputes the whole range.
 * Dates after today are never computed (placeholders).
 */
export async function getSummaries(ctx: Ctx, raw: SummariesInput): Promise<SummaryDay[]> {
  const { from, to, refresh } = summariesSchema.parse(raw);
  assertRange(from, to);
  const today = todayIn(ctx.tz);
  const yesterday = addDays(today, -1);
  const upTo = to < today ? to : today;

  const byDate = new Map<string, SummaryDay>();
  if (from <= upTo) {
    const existing = await findSummaryRows(db, ctx.userId, from, upTo);
    for (const r of existing) byDate.set(fromDbDate(r.localDate), toSummaryDay(r));

    const cutoff = Date.now() - SUMMARY_STALE_MS;
    const stale = dateRange(from, upTo).filter((date) => {
      const row = byDate.get(date);
      return refresh === true || !row || date >= yesterday || new Date(row.computedAt as string).getTime() < cutoff;
    });
    if (stale.length > 0) {
      const fresh = await recomputeSummaries(ctx, { from: stale[0] as string, to: stale[stale.length - 1] as string });
      for (const r of fresh) byDate.set(r.date, r);
    }
  }
  return dateRange(from, to).map((date) => byDate.get(date) ?? placeholder(date));
}
