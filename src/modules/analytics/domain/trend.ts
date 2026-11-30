import { addDays } from "@/lib/local-date";
import { dataCount, rollingSeries, type DayValue } from "./series";

// Trend language is gated (docs/01 guardrails): a direction is only claimed with at least 14 days
// that have data and a 7-day-average change above a metric-specific threshold.

export type TrendWord = "up" | "down" | "steady" | "not enough data";

export const TREND_MIN_DAYS_WITH_DATA = 14;

/** Change of the 7-day average (a week apart) that counts as movement; units are the metric's own. */
export const TREND_THRESHOLDS = {
  weight: 0.3,
  body_fat: 0.3,
  waist: 0.5,
  sleep: 15,
  protein: 5,
  kcal: 100,
  water: 250,
  steps: 500,
  recovery: 0.2,
  resting_hr: 2,
  vo2max: 0.5,
  run_distance: 500,
  training_volume: 500,
} as const;
export type TrendMetric = keyof typeof TREND_THRESHOLDS;

/**
 * "up" / "down" / "steady" / "not enough data". Compares the 7-day average at the last date with
 * the 7-day average a week earlier (each needs 4+ days with data). Needs 14+ days with data in total.
 */
export function trendLabel(series: ReadonlyArray<DayValue>, metricOrThreshold: TrendMetric | number): TrendWord {
  const threshold = typeof metricOrThreshold === "number" ? metricOrThreshold : TREND_THRESHOLDS[metricOrThreshold];
  if (dataCount(series).n < TREND_MIN_DAYS_WITH_DATA) return "not enough data";
  const sorted = [...series].sort((a, b) => (a.date < b.date ? -1 : 1));
  const rolling = rollingSeries(sorted);
  const last = sorted.length - 1;
  const now = rolling[last];
  const weekAgoDate = addDays(sorted[last]!.date, -7);
  const weekAgoIdx = sorted.findIndex((d) => d.date === weekAgoDate);
  const before = weekAgoIdx >= 0 ? rolling[weekAgoIdx] : null;
  if (now === null || now === undefined || before === null || before === undefined) return "not enough data";
  const diff = now - before;
  if (Math.abs(diff) < threshold) return "steady";
  return diff > 0 ? "up" : "down";
}

/** Plain-words trend; "trending" is only ever used for a gated direction. */
export function trendPhrase(word: TrendWord): string {
  if (word === "up") return "Trending up";
  if (word === "down") return "Trending down";
  if (word === "steady") return "Steady";
  return "Not enough data for a trend yet";
}
