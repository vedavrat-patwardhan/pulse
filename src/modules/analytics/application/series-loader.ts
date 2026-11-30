import type { Ctx } from "@/lib/context";
import { fromDbDate } from "@/lib/local-date";
import { localDayBounds, todayIn } from "@/lib/time";
import { recoveryScore } from "@/modules/recovery/domain/checkin";
import type { InsightMetric } from "../domain/catalog";
import { round, fillDays, type DayValue } from "../domain/series";
import { checkInRows, metricRows, waistRows } from "../infrastructure/analytics-repository";
import type { SummaryDay } from "./summaries";

/** DailySummary fields that carry a metric directly. */
export const SUMMARY_FIELD = {
  weight: "weightKg",
  sleep: "sleepMin",
  protein: "proteinG",
  kcal: "kcal",
  water: "waterMl",
  steps: "steps",
  run_distance: "runDistanceM",
  training_volume: "trainingVolumeKg",
} as const satisfies Partial<Record<InsightMetric, keyof SummaryDay>>;

export type SummaryMetric = keyof typeof SUMMARY_FIELD;
export const isSummaryMetric = (m: InsightMetric): m is SummaryMetric => m in SUMMARY_FIELD;

export function seriesFromSummaries(days: ReadonlyArray<SummaryDay>, metric: SummaryMetric): DayValue[] {
  const field = SUMMARY_FIELD[metric];
  return days.map((d) => ({ date: d.date, value: d[field] }));
}

/** Daily means of timestamped readings, keyed by local date. */
function dailyMeans(readings: ReadonlyArray<{ at: Date; value: number }>, tz: string): Map<string, number> {
  const groups = new Map<string, number[]>();
  for (const r of readings) {
    const k = todayIn(tz, r.at);
    groups.set(k, [...(groups.get(k) ?? []), r.value]);
  }
  return new Map([...groups].map(([k, v]) => [k, round(v.reduce((s, x) => s + x, 0) / v.length, 2)]));
}

export type ReadingMetric = "body_fat" | "muscle" | "waist" | "resting_hr" | "vo2max" | "recovery";

/** Daily series for metrics that are not in DailySummary (body composition, waist, vitals, check-in recovery). */
export async function loadReadingSeries(
  ctx: Ctx,
  metrics: ReadingMetric[],
  from: string,
  to: string,
): Promise<Record<ReadingMetric, DayValue[]>> {
  const start = localDayBounds(from, ctx.tz).start;
  const end = localDayBounds(to, ctx.tz).end;
  const want = new Set(metrics);
  const types = (
    [
      want.has("body_fat") && "body_fat_pct",
      want.has("muscle") && "skeletal_muscle_mass",
      want.has("resting_hr") && "resting_hr",
      want.has("vo2max") && "vo2max",
    ] as const
  ).filter((t): t is "body_fat_pct" | "skeletal_muscle_mass" | "resting_hr" | "vo2max" => typeof t === "string");

  const [rows, waist, checkIns] = await Promise.all([
    types.length ? metricRows(ctx.userId, types, start, end) : Promise.resolve([]),
    want.has("waist") ? waistRows(ctx.userId, start, end) : Promise.resolve([]),
    want.has("recovery") ? checkInRows(ctx.userId, from, to) : Promise.resolve([]),
  ]);

  const byType = (t: string) => dailyMeans(rows.filter((r) => r.type === t).map((r) => ({ at: r.measuredAt, value: r.value })), ctx.tz);
  // Waist: use the site the user logs most (navel unless the narrowest line has more entries).
  const navel = waist.filter((w) => w.site === "waist_navel");
  const narrow = waist.filter((w) => w.site === "waist_narrowest");
  const waistRowsPicked = narrow.length > navel.length ? narrow : navel;
  const recovery = new Map(
    checkIns.flatMap((c) => {
      const s = recoveryScore(c);
      return s === null ? [] : [[fromDbDate(c.localDate), s] as const];
    }),
  );

  const fill = (m: Map<string, number>) => fillDays(m, from, to);
  return {
    body_fat: fill(byType("body_fat_pct")),
    muscle: fill(byType("skeletal_muscle_mass")),
    waist: fill(dailyMeans(waistRowsPicked.map((w) => ({ at: w.measuredAt, value: w.valueCm })), ctx.tz)),
    resting_hr: fill(byType("resting_hr")),
    vo2max: fill(byType("vo2max")),
    recovery: fill(recovery),
  };
}

export const READING_METRICS: ReadonlySet<InsightMetric> = new Set(["body_fat", "waist", "resting_hr", "vo2max", "recovery"]);
