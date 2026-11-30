import { addDays } from "@/lib/local-date";
import { instantToLocalMinute, formatMinute, plannedToInstant, todayIn } from "@/lib/time";
import { METRIC_LABEL, SITE_LABEL, type MeasurementSiteKey, type MetricType } from "@/modules/metrics/domain/metrics";
import { fromCm, round, type LengthUnit } from "@/modules/metrics/domain/units";
import type { MetricOverview, SeriesPoint } from "@/modules/metrics/application/metrics";

// Pure UI logic for /me/body: formatting, ranges, chart data and honest wording.

export const MINUS = "−";

/** Metric types the screen shows, in display order (blood pressure has no UI yet). */
export const WEIGHT_TYPE: MetricType = "weight";
export const COMPOSITION_ORDER: MetricType[] = ["body_fat_pct", "fat_mass", "skeletal_muscle_mass", "body_water", "bmr"];
export const VITAL_ORDER: MetricType[] = ["resting_hr", "vo2max"];
export const ENTRY_TYPES: MetricType[] = [WEIGHT_TYPE, ...COMPOSITION_ORDER, ...VITAL_ORDER];

export const MASS_ENTRY_TYPES: ReadonlySet<MetricType> = new Set(["weight", "fat_mass", "skeletal_muscle_mass", "body_water"]);

export const NOT_MEDICAL_ADVICE = "PULSE is a personal wellness tool, not medical advice.";
export const NO_TREND_LINE = "Not enough data to show a trend yet (needs about 2 weeks).";

// ---- ranges

export const RANGE_OPTIONS = [
  { value: "30d", label: "30d", days: 30 },
  { value: "90d", label: "90d", days: 90 },
  { value: "1y", label: "1y", days: 365 },
] as const;
export type RangeKey = (typeof RANGE_OPTIONS)[number]["value"];

export function rangeBounds(range: RangeKey, today: string): { from: string; to: string } {
  const days = RANGE_OPTIONS.find((r) => r.value === range)?.days ?? 90;
  return { from: addDays(today, -(days - 1)), to: today };
}

// ---- numbers

export function fmtNumber(value: number, dp = 1): string {
  return round(value, dp).toFixed(dp).replace("-", MINUS);
}

/** "+0.6" / "−0.6" / "0.0"; never colour-only. */
export function fmtSigned(value: number, dp = 1): string {
  const r = round(value, dp);
  if (r === 0) return fmtNumber(0, dp);
  return `${r > 0 ? "+" : MINUS}${Math.abs(r).toFixed(dp)}`;
}

const DP: Record<MetricType, number> = {
  weight: 1, body_fat_pct: 1, fat_mass: 1, skeletal_muscle_mass: 1, body_water: 1,
  bmr: 0, resting_hr: 0, vo2max: 1, bp_systolic: 0, bp_diastolic: 0,
};
export const metricDp = (type: MetricType) => DP[type];

export function metricUnitLabel(type: MetricType, unit: string): string {
  return type === "bmr" ? "kcal/day" : unit;
}

/** "78.0 kg", "29.2 %" is written "29.2%". */
export function fmtMetric(type: MetricType, value: number, unit: string): string {
  const n = fmtNumber(value, DP[type]);
  return unit === "%" ? `${n}%` : `${n} ${metricUnitLabel(type, unit)}`;
}

export function fmtLength(cm: number, unit: LengthUnit): string {
  return `${fmtNumber(fromCm(cm, unit), 1)} ${unit}`;
}

export function parseNumber(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const siteLabel = (site: string, side: "left" | "right" | null) =>
  `${SITE_LABEL[site as MeasurementSiteKey] ?? site}${side ? ` (${side})` : ""}`;

// ---- sources

export const SOURCE_OPTIONS = [
  { value: "manual", label: "Manual" },
  { value: "smart_scale", label: "Smart scale" },
  { value: "device", label: "Watch / device" },
  { value: "import", label: "Import" },
];

export function sourceLabel(source: string): string {
  const [kind, detail] = source.split(":");
  const base = SOURCE_OPTIONS.find((o) => o.value === kind)?.label ?? (source === "onboarding-seed" ? "Onboarding" : source);
  return detail ? `${base} (${detail})` : base;
}

/** The standard options plus the entry's own source when it isn't one of them (e.g. "smart_scale:Model X"). */
export function sourceOptionsFor(current: string) {
  return SOURCE_OPTIONS.some((o) => o.value === current) ? SOURCE_OPTIONS : [...SOURCE_OPTIONS, { value: current, label: sourceLabel(current) }];
}

// ---- dates

const yearIn = (d: Date, tz: string) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric" }).format(d);

/** "28 Nov" (adds the year for another year than `now`). */
export function dateLabel(iso: string, tz: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const withYear = yearIn(d, tz) !== yearIn(now, tz);
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }).format(d);
}

export function localDateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)));
}

/** The user-local "YYYY-MM-DD" and "HH:mm" of an instant. */
export function toLocalParts(iso: string, tz: string): { date: string; time: string } {
  const at = new Date(iso);
  const date = todayIn(tz, at);
  return { date, time: formatMinute(instantToLocalMinute(at, date, tz)) };
}

export function timeToMinute(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** ISO instant for a local date + "HH:mm" in `tz`. */
export function toInstantIso(date: string, time: string, tz: string): string {
  return plannedToInstant(date, timeToMinute(time), tz).toISOString();
}

// ---- wording

/** Trend wording only when the backend says it has enough data. */
export function trendLine(trend: MetricOverview["trend"], type: MetricType, unit: string): string {
  if (trend.status !== "ok") return NO_TREND_LINE;
  const label = METRIC_LABEL[type].toLowerCase();
  if (trend.direction === "steady") return `Steady: your last 7 days of ${label} are close to the 7 before.`;
  const word = trend.direction === "up" ? "higher" : "lower";
  return `Your last 7 days of ${label} average ${word} than the 7 before (${fmtSigned(trend.change, DP[type])} ${metricUnitLabel(type, unit)}).`;
}

export function rollingLine(rolling7: number | null, type: MetricType, unit: string): string {
  return rolling7 === null ? "Needs 4 entries in a week" : fmtMetric(type, rolling7, unit);
}

// ---- charts

export type ChartPoint = { t: number; value: number; rolling: number | null; id: string; source: string };

export function toChartPoints(points: ReadonlyArray<SeriesPoint>, convert: (v: number) => number = (v) => v): ChartPoint[] {
  return points.map((p) => ({
    t: new Date(p.at).getTime(),
    value: convert(p.value),
    rolling: p.rolling7 === null ? null : convert(p.rolling7),
    id: p.id,
    source: p.source,
  }));
}

/** "12 entries on 9 days between 1 Sep and 30 Nov. Latest 78.0 kg; range 77.2 to 79.1 kg." */
export function seriesSummary(args: {
  label: string;
  points: ReadonlyArray<ChartPoint>;
  from: string;
  to: string;
  tz: string;
  format: (v: number) => string;
}): string {
  const { label, points, from, to, tz, format } = args;
  const span = `${localDateLabel(from)} to ${localDateLabel(to)}`;
  if (points.length === 0) return `No ${label.toLowerCase()} entries between ${span}.`;
  const days = new Set(points.map((p) => todayIn(tz, new Date(p.t)))).size;
  const values = points.map((p) => p.value);
  const latest = points[points.length - 1]!;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const entries = `${points.length} ${points.length === 1 ? "entry" : "entries"} on ${days} ${days === 1 ? "day" : "days"}`;
  return `${entries} between ${span}. Latest ${format(latest.value)}${points.length > 1 ? `; range ${format(lo)} to ${format(hi)}` : ""}.`;
}
