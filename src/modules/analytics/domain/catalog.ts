import { TREND_THRESHOLDS } from "./trend";

// The metrics Insights can chart and deep-dive.

export const INSIGHT_METRICS = [
  "weight", "body_fat", "waist", "sleep", "protein", "kcal", "water", "steps", "recovery",
  "resting_hr", "vo2max", "run_distance", "training_volume",
] as const;
export type InsightMetric = (typeof INSIGHT_METRICS)[number];

export function isInsightMetric(value: unknown): value is InsightMetric {
  return typeof value === "string" && (INSIGHT_METRICS as readonly string[]).includes(value);
}

/** How a day's value is drawn: a line (body readings, scores) or bars (amounts per day). */
export type MetricKind = "line" | "bar";

export type MetricMeta = {
  label: string;
  unit: string;
  dp: number;
  kind: MetricKind;
  /** The summed or averaged-per-day meaning of an entry: "mean" of the day's readings, or a "total" for the day. */
  daily: "mean" | "total";
  /** Where entries are edited. */
  editHref: string;
  editLabel: string;
  threshold: number;
  /** Stored value / divisor = displayed value (sleep minutes -> hours, run metres -> km). */
  divisor: number;
};

export const METRIC_META: Record<InsightMetric, MetricMeta> = {
  weight: { label: "Weight", unit: "kg", dp: 1, kind: "line", daily: "mean", editHref: "/me/body", editLabel: "Edit in Body", threshold: TREND_THRESHOLDS.weight, divisor: 1 },
  body_fat: { label: "Body fat", unit: "%", dp: 1, kind: "line", daily: "mean", editHref: "/me/body", editLabel: "Edit in Body", threshold: TREND_THRESHOLDS.body_fat, divisor: 1 },
  waist: { label: "Waist", unit: "cm", dp: 1, kind: "line", daily: "mean", editHref: "/me/body", editLabel: "Edit in Body", threshold: TREND_THRESHOLDS.waist, divisor: 1 },
  sleep: { label: "Sleep duration", unit: "h", dp: 1, kind: "bar", daily: "total", editHref: "/me/sleep", editLabel: "Edit in Sleep", threshold: TREND_THRESHOLDS.sleep, divisor: 60 },
  protein: { label: "Protein", unit: "g", dp: 0, kind: "bar", daily: "total", editHref: "/nutrition", editLabel: "Open in Nutrition", threshold: TREND_THRESHOLDS.protein, divisor: 1 },
  kcal: { label: "Calories", unit: "kcal", dp: 0, kind: "bar", daily: "total", editHref: "/nutrition", editLabel: "Open in Nutrition", threshold: TREND_THRESHOLDS.kcal, divisor: 1 },
  water: { label: "Water", unit: "ml", dp: 0, kind: "bar", daily: "total", editHref: "/nutrition/water", editLabel: "Open Water", threshold: TREND_THRESHOLDS.water, divisor: 1 },
  steps: { label: "Steps", unit: "steps", dp: 0, kind: "bar", daily: "total", editHref: "/me/steps", editLabel: "Edit in Steps", threshold: TREND_THRESHOLDS.steps, divisor: 1 },
  recovery: { label: "Recovery check-in", unit: "of 5", dp: 1, kind: "line", daily: "mean", editHref: "/me/recovery", editLabel: "Edit in Recovery", threshold: TREND_THRESHOLDS.recovery, divisor: 1 },
  resting_hr: { label: "Resting heart rate", unit: "bpm", dp: 0, kind: "line", daily: "mean", editHref: "/me/body", editLabel: "Edit in Body", threshold: TREND_THRESHOLDS.resting_hr, divisor: 1 },
  vo2max: { label: "VO₂max", unit: "ml/kg/min", dp: 1, kind: "line", daily: "mean", editHref: "/me/body", editLabel: "Edit in Body", threshold: TREND_THRESHOLDS.vo2max, divisor: 1 },
  run_distance: { label: "Run distance", unit: "km", dp: 1, kind: "bar", daily: "total", editHref: "/train/history", editLabel: "Open in Train", threshold: TREND_THRESHOLDS.run_distance, divisor: 1000 },
  training_volume: { label: "Training volume", unit: "kg", dp: 0, kind: "bar", daily: "total", editHref: "/train/history", editLabel: "Open in Train", threshold: TREND_THRESHOLDS.training_volume, divisor: 1 },
};
