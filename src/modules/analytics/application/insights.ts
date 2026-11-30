import type { Ctx } from "@/lib/context";
import { InvalidInputError } from "@/lib/errors";
import { vacationDatesInRange } from "@/modules/vacation/application/vacations";
import { addDays, fromDbDate } from "@/lib/local-date";
import { formatMinute, instantToLocalMinute, localDayBounds, todayIn } from "@/lib/time";
import { recoveryScore } from "@/modules/recovery/domain/checkin";
import { describeConsistency } from "@/modules/sleep/domain/sleep";
import { adherence, heatmapData, type Adherence, type HeatmapPoint } from "../domain/adherence";
import { atLeast, hitRate, kcalBand, type Band, type HitRate } from "../domain/bands";
import { weeklyBuckets, type WeekBucket } from "../domain/buckets";
import { METRIC_META, type InsightMetric, type MetricMeta } from "../domain/catalog";
import { daysBetween, isoWeekLabel, previousPeriod, weekStartsBetween } from "../domain/dates";
import { prTimeline, type PrItem } from "../domain/pr";
import { runTotals, runWeekly, type RunTotals, type RunWeek } from "../domain/running";
import { periodSentence } from "../domain/sentence";
import { dataCount, maskDates, mean, periodComparison, rollingSeries, round, slice, type DayValue } from "../domain/series";
import { sleepSummary } from "../domain/sleep";
import { mainLifts, strengthProgression } from "../domain/strength";
import { EMPTY_TARGETS, targetsTimeline, type TargetHistoryRow, type TargetSnapshot } from "../domain/targets";
import { trendLabel, type TrendWord } from "../domain/trend";
import {
  checkInRows,
  metricRows,
  sleepRows,
  stepRows,
  targetSettings,
  waistRows,
} from "../infrastructure/analytics-repository";
import {
  insightsSchema,
  metricDetailSchema,
  type InsightRange,
  type InsightsInput,
  type MetricDetailInput,
} from "../schemas";
import { isSummaryMetric, loadReadingSeries, seriesFromSummaries, type ReadingMetric } from "./series-loader";
import { getSummaries, type SummaryDay } from "./summaries";
import { getTrainingData } from "./training-data";

const MAX_CUSTOM_DAYS = 366;
/** Days read before the range so the first day's 7-day average has its window. */
const LEAD_DAYS = 6;

// ---- shapes returned to the UI (plain JSON)

export type BlockPoint = { date: string; value: number | null; rolling: number | null };

export type SeriesBlock = {
  /** An InsightMetric, or "fibre" / "muscle" (shown on the page but not deep-dive metrics). */
  metric: string;
  label: string;
  unit: string;
  dp: number;
  kind: "line" | "bar";
  /** Values in display units (hours for sleep, km for runs). */
  points: BlockPoint[];
  /** Days with data / days counted. Vacation days are inactive, so they are in neither number. */
  n: number;
  N: number;
  /** Vacation days inside the range (excluded from n/N, the trend and the hit rate; logged data still shows). */
  vacationDays: number;
  avg: number | null;
  latest: { date: string; value: number } | null;
  trend: TrendWord;
  /** Present only when comparing with the previous period. */
  comparison: { previousAvg: number | null; previousN: number; change: number | null; changePct: number | null } | null;
  /** Target band in display units (the current target). */
  band: Band | null;
  /** Days within the band that applied on each date. */
  hit: HitRate | null;
};

export type LiftSeries = {
  exerciseId: string;
  exercise: string;
  points: Array<{ weekStart: string; label: string; e1rm: number | null }>;
};

export type SleepBlock = SeriesBlock & {
  consistency: {
    nights: number;
    bedtimeSdMin: number | null;
    wakeSdMin: number | null;
    bedtimeWords: string | null;
    wakeWords: string | null;
  };
};

export type InsightsData = {
  range: { key: InsightRange; from: string; to: string; days: number; today: string; vacationDays: number };
  compare: { from: string; to: string } | null;
  sentence: string;
  targets: TargetSnapshot;
  body: { weight: SeriesBlock; bodyFat: SeriesBlock; waist: SeriesBlock; muscle: SeriesBlock };
  training: {
    gymSessions: number;
    runSessions: number;
    weeklyVolume: Array<{ key: string; label: string; current: number; previous: number }>;
    /** Weeks (labels) with no logged strength volume, which the bars show as empty rather than zero. */
    weeksWithoutVolume: string[];
    runWeeks: RunWeek[];
    runTotals: RunTotals;
    lifts: LiftSeries[];
    prs: PrItem[];
  };
  habits: { adherence: Adherence; heatmap: HeatmapPoint[]; sleep: SleepBlock; water: SeriesBlock; steps: SeriesBlock };
  nutrition: { kcal: SeriesBlock; protein: SeriesBlock; fibre: SeriesBlock };
};

// ---- helpers

/** Turns a range key into dates. Presets end today; a custom range is clamped to today and to a year. */
export function resolveRange(key: InsightRange, today: string, from?: string, to?: string): { from: string; to: string } {
  if (key === "7d") return { from: addDays(today, -6), to: today };
  if (key === "30d") return { from: addDays(today, -29), to: today };
  if (key === "90d") return { from: addDays(today, -89), to: today };
  if (!from || !to) throw new InvalidInputError("Choose a start and end date for a custom range.");
  const end = to > today ? today : to;
  if (from > end) throw new InvalidInputError("The range end is before its start.");
  if (daysBetween(from, end) > MAX_CUSTOM_DAYS) throw new InvalidInputError("Custom ranges can cover up to a year.");
  return { from, to: end };
}

const toDisplay = (v: number | null, divisor: number, dp: number) => (v === null ? null : round(v / divisor, Math.max(dp, 2)));

const FIBRE_META: MetricMeta & { trendThreshold: number } = { ...METRIC_META.protein, label: "Fibre", trendThreshold: 3 };
const MUSCLE_META: MetricMeta = { ...METRIC_META.weight, label: "Skeletal muscle mass", threshold: 0.3 };

type BlockOpts = { band?: Band | null; hit?: HitRate | null; compare: boolean; vacation?: ReadonlySet<string> };

/** `full` covers the lead-in days, the range and (when comparing) the previous period. Values are in stored units. */
function buildBlock(
  metric: string,
  meta: MetricMeta,
  trendThreshold: number,
  full: ReadonlyArray<DayValue>,
  from: string,
  to: string,
  opts: BlockOpts,
): SeriesBlock {
  const rolling = rollingSeries(full);
  const rollingByDate = new Map(full.map((d, i) => [d.date, rolling[i] ?? null]));
  const inRange = slice(full, from, to);
  const counted = maskDates(inRange, opts.vacation).filter((d) => !opts.vacation?.has(d.date));
  const { n, N } = dataCount(counted);
  const withData = inRange.filter((d) => d.value !== null);
  const last = withData[withData.length - 1];
  const cmp = opts.compare ? periodComparison(full, from, to) : null;
  const div = meta.divisor;
  return {
    metric,
    label: meta.label,
    unit: meta.unit,
    dp: meta.dp,
    kind: meta.kind,
    points: inRange.map((d) => ({
      date: d.date,
      value: toDisplay(d.value, div, meta.dp),
      rolling: toDisplay(rollingByDate.get(d.date) ?? null, div, meta.dp),
    })),
    n,
    N,
    vacationDays: inRange.length - counted.length,
    avg: toDisplay(mean(inRange.map((d) => d.value)).avg, div, meta.dp),
    latest: last && last.value !== null ? { date: last.date, value: toDisplay(last.value, div, meta.dp) as number } : null,
    trend: trendLabel(maskDates(inRange, opts.vacation), trendThreshold),
    comparison: cmp
      ? {
          previousAvg: toDisplay(cmp.previous.avg, div, meta.dp),
          previousN: cmp.previous.n,
          change: toDisplay(cmp.change, div, meta.dp),
          changePct: cmp.changePct,
        }
      : null,
    band: opts.band ?? null,
    hit: opts.hit ?? null,
  };
}

const block = (metric: InsightMetric, full: ReadonlyArray<DayValue>, from: string, to: string, opts: BlockOpts) =>
  buildBlock(metric, METRIC_META[metric], METRIC_META[metric].threshold, full, from, to, opts);

function bandDisplay(band: Band | null, divisor: number): Band | null {
  if (!band) return null;
  return { min: band.min === null ? null : band.min / divisor, max: band.max === null ? null : band.max / divisor };
}

const proteinBandOf = (t: TargetSnapshot): Band | null =>
  t.proteinMinG !== null || t.proteinMaxG !== null ? { min: t.proteinMinG, max: t.proteinMaxG } : null;
const sleepBandOf = (t: TargetSnapshot): Band | null =>
  t.sleepTargetMinMin !== null || t.sleepTargetMaxMin !== null ? { min: t.sleepTargetMinMin, max: t.sleepTargetMaxMin } : null;

/** The targets in force today plus a lookup of the targets that applied on any date. */
export async function loadTargets(userId: string) {
  const { settings, history } = await targetSettings(userId);
  const current: TargetSnapshot = { ...EMPTY_TARGETS, ...(settings ?? {}) };
  const rows: TargetHistoryRow[] = history.map((h) => ({
    effectiveFrom: fromDbDate(h.effectiveFrom),
    snapshot: (h.snapshot ?? {}) as TargetHistoryRow["snapshot"],
  }));
  return { current, on: targetsTimeline(rows, current) };
}

// ---- insights page

export async function getInsights(ctx: Ctx, raw: InsightsInput): Promise<InsightsData> {
  const input = insightsSchema.parse(raw);
  const today = todayIn(ctx.tz);
  const { from, to } = resolveRange(input.range, today, input.from, input.to);
  const days = daysBetween(from, to);
  const prev = input.compare ? previousPeriod(from, to) : null;
  const compare = prev !== null;
  const leadFrom = addDays(from, -LEAD_DAYS);

  const [curSummaries, prevSummaries, targets, readings, sleepNights, training, vacation] = await Promise.all([
    getSummaries(ctx, { from: leadFrom, to }),
    prev ? getSummaries(ctx, { from: prev.from, to: prev.to }) : Promise.resolve([] as SummaryDay[]),
    loadTargets(ctx.userId),
    loadReadingSeries(ctx, ["body_fat", "muscle", "waist"], prev ? addDays(prev.from, -LEAD_DAYS) : leadFrom, to),
    sleepRows(ctx.userId, from, to),
    getTrainingData(ctx, from, to),
    vacationDatesInRange(ctx.userId, prev ? prev.from : leadFrom, to),
  ]);
  const vacationInRange = [...vacation].filter((d) => d >= from && d <= to).length;

  const seen = new Set(prevSummaries.map((d) => d.date));
  const allSummaries = [...prevSummaries, ...curSummaries.filter((d) => !seen.has(d.date))];
  const full = (metric: Parameters<typeof seriesFromSummaries>[1]) => seriesFromSummaries(allSummaries, metric);
  const cur = targets.current;
  const hitFor = (series: DayValue[], bandOn: (date: string) => Band | null) => hitRate(slice(series, from, to), bandOn, vacation);

  const sleepFull = full("sleep");
  const proteinFull = full("protein");
  const kcalFull = full("kcal");
  const waterFull = full("water");
  const stepsFull = full("steps");
  const fibreFull: DayValue[] = allSummaries.map((d) => ({ date: d.date, value: d.fibreG }));

  const nights = sleepNights.map((n) => {
    const wakeDate = fromDbDate(n.wakeDate);
    const clock = (d: Date) => (((instantToLocalMinute(d, wakeDate, ctx.tz) % 1440) + 1440) % 1440);
    return { durationMin: n.durationMin, bedtimeMinute: clock(n.bedtimeAt), wakeMinute: clock(n.wakeAt) };
  });
  const sleepStats = sleepSummary(nights);

  const sleepBlock = block("sleep", sleepFull, from, to, {
    compare,
    vacation,
    band: bandDisplay(sleepBandOf(cur), 60),
    hit: hitFor(sleepFull, (d) => sleepBandOf(targets.on(d))),
  });
  const proteinBlock = block("protein", proteinFull, from, to, {
    compare,
    vacation,
    band: proteinBandOf(cur),
    hit: hitFor(proteinFull, (d) => proteinBandOf(targets.on(d))),
  });
  const kcalBlock = block("kcal", kcalFull, from, to, {
    compare,
    vacation,
    band: kcalBand(cur.kcalTarget),
    hit: hitFor(kcalFull, (d) => kcalBand(targets.on(d).kcalTarget)),
  });
  const fibreBlock = buildBlock("fibre", FIBRE_META, FIBRE_META.trendThreshold, fibreFull, from, to, {
    compare,
    vacation,
    band: atLeast(cur.fibreTargetG),
    hit: hitFor(fibreFull, (d) => atLeast(targets.on(d).fibreTargetG)),
  });

  // Training: weekly strength volume (optionally against the previous period's weeks, in order).
  const volumeFull = full("training_volume");
  const curWeeks = weeklyBuckets(volumeFull, from, to, "sum");
  const prevWeeks: WeekBucket[] = prev ? weeklyBuckets(volumeFull, prev.from, prev.to, "sum") : [];
  const weeklyVolume = curWeeks.map((w, i) => ({
    key: w.weekStart,
    label: w.label,
    current: w.value ?? 0,
    previous: prevWeeks[i]?.value ?? 0,
  }));

  const lifts = mainLifts(strengthProgression(training.sets), 4).map((l): LiftSeries => {
    const byWeek = new Map(l.points.map((p) => [p.weekStart, p.e1rm]));
    return {
      exerciseId: l.exerciseId,
      exercise: l.exercise,
      points: weekStartsBetween(from, to).map((w) => ({ weekStart: w, label: isoWeekLabel(w), e1rm: byWeek.get(w) ?? null })),
    };
  });

  const gymSessions = training.sessions.filter((s) => s.kind === "gym").length;
  const runSessions = training.sessions.filter((s) => s.kind === "run").length;
  const inRangeSummaries = curSummaries.filter((d) => d.date >= from);
  const adh = adherence(
    inRangeSummaries.map((d) => ({ date: d.date, planned: d.plannedCount, completed: d.completedCount, skipped: d.skippedCount })),
    today,
    vacation,
  );

  return {
    range: { key: input.range, from, to, days, today, vacationDays: vacationInRange },
    compare: prev ? { from: prev.from, to: prev.to } : null,
    sentence: periodSentence({
      completed: adh.completed,
      planned: adh.planned,
      gymSessions,
      runSessions,
      proteinAvgG: mean(slice(proteinFull, from, to).map((d) => d.value)).avg,
      vacationDays: vacationInRange,
    }),
    targets: cur,
    body: {
      weight: block("weight", full("weight"), from, to, { compare, vacation }),
      bodyFat: block("body_fat", readings.body_fat, from, to, { compare, vacation }),
      waist: block("waist", readings.waist, from, to, { compare, vacation }),
      muscle: buildBlock("muscle", MUSCLE_META, MUSCLE_META.threshold, readings.muscle, from, to, { compare, vacation }),
    },
    training: {
      gymSessions,
      runSessions,
      weeklyVolume,
      weeksWithoutVolume: curWeeks.filter((w) => w.value === null).map((w) => w.label),
      runWeeks: runWeekly(training.runs, from, to),
      runTotals: runTotals(training.runs),
      lifts,
      prs: prTimeline(training.prs, (iso) => todayIn(ctx.tz, new Date(iso)), 12),
    },
    habits: {
      adherence: adh,
      heatmap: heatmapData(
        inRangeSummaries.map((d) => ({ date: d.date, planned: d.plannedCount, completed: d.completedCount })),
        today,
        vacation,
      ),
      sleep: {
        ...sleepBlock,
        consistency: {
          nights: sleepStats.nights,
          bedtimeSdMin: sleepStats.consistency.bedtimeSdMin,
          wakeSdMin: sleepStats.consistency.wakeSdMin,
          bedtimeWords: describeConsistency(sleepStats.consistency.bedtimeSdMin),
          wakeWords: describeConsistency(sleepStats.consistency.wakeSdMin),
        },
      },
      water: block("water", waterFull, from, to, {
        compare,
        vacation,
        band: atLeast(cur.waterTargetMl),
        hit: hitFor(waterFull, (d) => atLeast(targets.on(d).waterTargetMl)),
      }),
      steps: block("steps", stepsFull, from, to, {
        compare,
        vacation,
        band: atLeast(cur.stepsTarget),
        hit: hitFor(stepsFull, (d) => atLeast(targets.on(d).stepsTarget)),
      }),
    },
    nutrition: { kcal: kcalBlock, protein: proteinBlock, fibre: fibreBlock },
  };
}

// ---- single-metric deep dive

export type MetricEntry = {
  key: string;
  date: string;
  /** "HH:MM" local time when the entry has one. */
  time: string | null;
  /** Display units. */
  value: number;
  source: string;
  /** Where this entry is edited. */
  href: string;
};

export type MetricDetail = {
  metric: InsightMetric;
  from: string;
  to: string;
  block: SeriesBlock;
  entries: MetricEntry[];
  editHref: string;
  editLabel: string;
};

const ENTRY_LIMIT = 200;

/** One metric over a range: the chart block (always with the previous-period comparison) and its entries, newest first. */
export async function getMetricDetail(ctx: Ctx, raw: MetricDetailInput): Promise<MetricDetail> {
  const { metric, from, to } = metricDetailSchema.parse(raw);
  const span = daysBetween(from, to);
  if (span === 0) throw new InvalidInputError("The range end is before its start.");
  if (span > MAX_CUSTOM_DAYS) throw new InvalidInputError("Ranges can cover up to a year.");
  const meta = METRIC_META[metric];
  const prev = previousPeriod(from, to);
  const fullFrom = addDays(prev.from, -LEAD_DAYS);
  const start = localDayBounds(from, ctx.tz).start;
  const end = localDayBounds(to, ctx.tz).end;
  const dateOf = (d: Date) => todayIn(ctx.tz, d);
  const timeOf = (d: Date) => formatMinute(((instantToLocalMinute(d, dateOf(d), ctx.tz) % 1440) + 1440) % 1440);
  const reading = (id: string, at: Date, value: number, source: string): MetricEntry => ({
    key: id,
    date: dateOf(at),
    time: timeOf(at),
    value,
    source,
    href: meta.editHref,
  });

  const [targets, vacation] = await Promise.all([loadTargets(ctx.userId), vacationDatesInRange(ctx.userId, fullFrom, to)]);
  const cur = targets.current;
  let series: DayValue[];
  let entries: MetricEntry[] = [];
  let band: Band | null = null;
  let bandOn: ((date: string) => Band | null) | null = null;

  if (isSummaryMetric(metric)) {
    const days = await getSummaries(ctx, { from: fullFrom, to });
    series = seriesFromSummaries(days, metric);
    const daily = (source: string, href: (date: string) => string): MetricEntry[] =>
      series
        .filter((d) => d.date >= from && d.date <= to && d.value !== null)
        .map((d) => ({ key: d.date, date: d.date, time: null, value: round((d.value as number) / meta.divisor, 2), source, href: href(d.date) }));

    if (metric === "sleep") {
      const rows = await sleepRows(ctx.userId, from, to);
      entries = rows.map((r) => ({
        key: r.id,
        date: fromDbDate(r.wakeDate),
        time: timeOf(r.wakeAt),
        value: round(r.durationMin / 60, 2),
        source: r.source,
        href: meta.editHref,
      }));
      band = sleepBandOf(cur);
      bandOn = (d) => sleepBandOf(targets.on(d));
    } else if (metric === "steps") {
      const rows = await stepRows(ctx.userId, from, to);
      entries = rows.map((r) => ({ key: r.id, date: fromDbDate(r.localDate), time: null, value: r.steps, source: r.source, href: meta.editHref }));
      band = atLeast(cur.stepsTarget);
      bandOn = (d) => atLeast(targets.on(d).stepsTarget);
    } else if (metric === "weight") {
      const rows = await metricRows(ctx.userId, ["weight"], start, end);
      entries = rows.map((r) => reading(r.id, r.measuredAt, r.value, r.source));
    } else if (metric === "run_distance") {
      const sessions = (await getTrainingData(ctx, from, to)).sessions.filter((s) => s.kind === "run" && s.distanceM !== null);
      entries = sessions.map((s) => ({
        key: s.id,
        date: s.date,
        time: null,
        value: round((s.distanceM as number) / 1000, 2),
        source: "Run",
        href: `/train/history/${s.id}`,
      }));
    } else if (metric === "protein") {
      entries = daily("Meals", (d) => `/nutrition?date=${d}`);
      band = proteinBandOf(cur);
      bandOn = (d) => proteinBandOf(targets.on(d));
    } else if (metric === "kcal") {
      entries = daily("Meals", (d) => `/nutrition?date=${d}`);
      band = kcalBand(cur.kcalTarget);
      bandOn = (d) => kcalBand(targets.on(d).kcalTarget);
    } else if (metric === "water") {
      entries = daily("Water log", () => meta.editHref);
      band = atLeast(cur.waterTargetMl);
      bandOn = (d) => atLeast(targets.on(d).waterTargetMl);
    } else {
      entries = daily("Sessions", () => meta.editHref);
    }
  } else {
    const key = metric as ReadingMetric;
    series = (await loadReadingSeries(ctx, [key], fullFrom, to))[key];
    if (metric === "recovery") {
      const rows = await checkInRows(ctx.userId, from, to);
      entries = rows.flatMap((r) => {
        const s = recoveryScore(r);
        return s === null ? [] : [{ key: r.id, date: fromDbDate(r.localDate), time: null, value: s, source: "Check-in", href: meta.editHref }];
      });
    } else if (metric === "waist") {
      const rows = await waistRows(ctx.userId, start, end);
      entries = rows.map((r) => reading(r.id, r.measuredAt, r.valueCm, r.source));
    } else {
      const type = metric === "body_fat" ? "body_fat_pct" : (metric as "resting_hr" | "vo2max");
      const rows = await metricRows(ctx.userId, [type], start, end);
      entries = rows.map((r) => reading(r.id, r.measuredAt, r.value, r.source));
    }
  }

  entries.sort((a, b) => (a.date === b.date ? (b.time ?? "").localeCompare(a.time ?? "") : a.date < b.date ? 1 : -1));
  const hit = bandOn ? hitRate(slice(series, from, to), bandOn, vacation) : null;
  return {
    metric,
    from,
    to,
    block: block(metric, series, from, to, { compare: true, vacation, band: bandDisplay(band, meta.divisor), hit }),
    entries: entries.slice(0, ENTRY_LIMIT),
    editHref: meta.editHref,
    editLabel: meta.editLabel,
  };
}
