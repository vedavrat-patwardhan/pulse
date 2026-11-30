import { toKg, round, type MassUnit } from "./units";

// Pure health-metric rules.

export const METRIC_TYPES = [
  "weight", "body_fat_pct", "fat_mass", "skeletal_muscle_mass", "body_water", "bmr", "resting_hr", "vo2max",
  "bp_systolic", "bp_diastolic",
] as const;
export type MetricType = (typeof METRIC_TYPES)[number];

export const METRIC_LABEL: Record<MetricType, string> = {
  weight: "Weight",
  body_fat_pct: "Body fat",
  fat_mass: "Fat mass",
  skeletal_muscle_mass: "Skeletal muscle mass",
  body_water: "Body water",
  bmr: "BMR",
  resting_hr: "Resting heart rate",
  vo2max: "VO₂max",
  bp_systolic: "Systolic BP",
  bp_diastolic: "Diastolic BP",
};

/** Canonical unit per type. Mass types are stored in kg. */
export const METRIC_UNIT: Record<MetricType, string> = {
  weight: "kg",
  body_fat_pct: "%",
  fat_mass: "kg",
  skeletal_muscle_mass: "kg",
  body_water: "kg",
  bmr: "kcal",
  resting_hr: "bpm",
  vo2max: "ml/kg/min",
  bp_systolic: "mmHg",
  bp_diastolic: "mmHg",
};

const MASS_TYPES: ReadonlySet<MetricType> = new Set(["weight", "fat_mass", "skeletal_muscle_mass", "body_water"]);

/** Plausible ranges in canonical units; rejects typos like 780 kg. */
export const METRIC_RANGE: Record<MetricType, [number, number]> = {
  weight: [20, 400],
  body_fat_pct: [2, 75],
  fat_mass: [1, 250],
  skeletal_muscle_mass: [5, 100],
  body_water: [10, 200],
  bmr: [500, 5000],
  resting_hr: [25, 220],
  vo2max: [10, 90],
  bp_systolic: [60, 260],
  bp_diastolic: [30, 160],
};

/** Body-composition types a consumer scale/watch only estimates. */
export const COMPOSITION_TYPES: ReadonlySet<MetricType> = new Set([
  "body_fat_pct", "fat_mass", "skeletal_muscle_mass", "body_water", "bmr",
]);

/** Converts an entered value to the canonical unit for its type (lb -> kg for mass types). */
export function toCanonical(type: MetricType, value: number, unit: string): { value: number; unit: string } {
  const canonical = METRIC_UNIT[type];
  if (MASS_TYPES.has(type) && unit === "lb") return { value: round(toKg(value, unit as MassUnit), 2), unit: canonical };
  return { value, unit: canonical };
}

/** True when the unit is acceptable for the type (kg or lb for mass types, the canonical unit otherwise). */
export function isUnitValidFor(type: MetricType, unit: string): boolean {
  return unit === METRIC_UNIT[type] || (MASS_TYPES.has(type) && unit === "lb");
}

/** Values from a smart scale, watch or import are estimates; manual entries are not. */
export function isEstimateSource(type: MetricType, source: string): boolean {
  return COMPOSITION_TYPES.has(type) || type === "vo2max" ? source !== "manual" && source !== "onboarding-seed" : false;
}

const DAY_MS = 86_400_000;

export type MetricPoint = { at: Date; value: number };

export const ROLLING_WINDOW_DAYS = 7;
export const ROLLING_MIN_POINTS = 4;

/** Mean of points in the `windowDays` ending at `end`; null with fewer than `minPoints`. */
export function rollingAverage(
  points: ReadonlyArray<MetricPoint>,
  end: Date,
  windowDays = ROLLING_WINDOW_DAYS,
  minPoints = ROLLING_MIN_POINTS,
): number | null {
  const from = end.getTime() - windowDays * DAY_MS;
  const win = points.filter((p) => p.at.getTime() > from && p.at.getTime() <= end.getTime());
  if (win.length < minPoints) return null;
  return round(win.reduce((s, p) => s + p.value, 0) / win.length, 2);
}

/** The latest point at or before `end - days`, i.e. "what it was N days ago"; null if none. */
export function valueDaysAgo(points: ReadonlyArray<MetricPoint>, now: Date, days: number): MetricPoint | null {
  const cutoff = now.getTime() - days * DAY_MS;
  let best: MetricPoint | null = null;
  for (const p of points) {
    if (p.at.getTime() <= cutoff && (best === null || p.at.getTime() > best.at.getTime())) best = p;
  }
  return best;
}

export type Delta = { from: number; to: number; change: number };
const delta = (from: number, to: number): Delta => ({ from, to, change: round(to - from, 2) });

export type MetricSummary = {
  latest: MetricPoint | null;
  /** 7-day rolling average, null with fewer than 4 points in the window. */
  rolling: number | null;
  /** Latest vs the very first entry. */
  sinceBaseline: Delta | null;
  /** Latest vs the entry from `daysAgo` days earlier (or older). */
  vsDaysAgo: Delta | null;
  daysAgo: number;
  count: number;
};

/** Latest, rolling average (as of the latest entry) and deltas for one metric series. Sorted internally. */
export function summarizeMetric(points: ReadonlyArray<MetricPoint>, daysAgo = 30): MetricSummary {
  const sorted = [...points].sort((a, b) => a.at.getTime() - b.at.getTime());
  const latest = sorted[sorted.length - 1] ?? null;
  const first = sorted[0] ?? null;
  const past = latest ? valueDaysAgo(sorted, latest.at, daysAgo) : null;
  return {
    latest,
    rolling: latest ? rollingAverage(sorted, latest.at) : null,
    sinceBaseline: latest && first && first !== latest ? delta(first.value, latest.value) : null,
    vsDaysAgo: latest && past ? delta(past.value, latest.value) : null,
    daysAgo,
    count: sorted.length,
  };
}

export const TREND_MIN_SPAN_DAYS = 14;
export const TREND_THRESHOLD = 0.005;

export type TrendLabel =
  | { status: "not_enough_data"; spanDays: number }
  | { status: "ok"; direction: "up" | "down" | "steady"; change: number };

/**
 * A direction is only claimed with at least 14 days between the first and last entry, and at
 * least 2 entries in each of the last two 7-day windows. A change under 0.5% reads as steady.
 */
export function trendLabel(points: ReadonlyArray<MetricPoint>, now: Date): TrendLabel {
  const sorted = [...points].sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const spanDays = first && last ? Math.floor((last.at.getTime() - first.at.getTime()) / DAY_MS) : 0;
  if (spanDays < TREND_MIN_SPAN_DAYS) return { status: "not_enough_data", spanDays };
  const end = now.getTime();
  const mean = (a: number, b: number) => {
    const w = sorted.filter((p) => p.at.getTime() > end - b * DAY_MS && p.at.getTime() <= end - a * DAY_MS);
    return w.length >= 2 ? w.reduce((s, p) => s + p.value, 0) / w.length : null;
  };
  const recent = mean(0, 7);
  const prior = mean(7, 14);
  if (recent === null || prior === null) return { status: "not_enough_data", spanDays };
  const change = round(recent - prior, 2);
  const direction = Math.abs(change) / prior < TREND_THRESHOLD ? "steady" : change > 0 ? "up" : "down";
  return { status: "ok", direction, change };
}

// ---- body measurements

export const MEASUREMENT_SITES = [
  "waist_navel", "waist_narrowest", "chest", "hips", "thigh", "arm", "neck",
] as const;
export type MeasurementSiteKey = (typeof MEASUREMENT_SITES)[number];

export const SITE_LABEL: Record<MeasurementSiteKey, string> = {
  waist_navel: "Waist (navel)",
  waist_narrowest: "Waist (narrowest)",
  chest: "Chest",
  hips: "Hips",
  thigh: "Thigh",
  arm: "Arm",
  neck: "Neck",
};

/** Sites that have a left/right side. */
export const SIDED_SITES: ReadonlySet<string> = new Set(["thigh", "arm"]);

export function measurementKey(site: string, side: string | null): string {
  return side ? `${site}:${side}` : site;
}
