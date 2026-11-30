import type { TrendWord } from "@/modules/analytics/domain/trend";

// Pure formatting for the Insights screens. Numbers arrive in display units already.

export const MINUS = "−";

export function fmt(value: number, dp = 1): string {
  const r = Math.round(value * 10 ** dp) / 10 ** dp;
  return r.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp }).replace("-", MINUS);
}

export function fmtSigned(value: number, dp = 1): string {
  const r = Math.round(value * 10 ** dp) / 10 ** dp;
  if (r === 0) return fmt(0, dp);
  return `${r > 0 ? "+" : MINUS}${Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
}

/** "78.4 kg"; units that read as words get a space, percent does not. */
export function withUnit(value: number, dp: number, unit: string): string {
  return unit === "%" ? `${fmt(value, dp)}%` : `${fmt(value, dp)} ${unit}`;
}

/** "14 of 30 days with data" */
export function dataLine(n: number, N: number): string {
  return `${n} of ${N} ${N === 1 ? "day" : "days"} with data`;
}

/** The only place a direction is spoken; "not enough data" when the gate has not opened. */
export function trendText(trend: TrendWord): string {
  if (trend === "up") return "Trending up";
  if (trend === "down") return "Trending down";
  if (trend === "steady") return "Steady";
  return "Not enough data for a trend yet";
}

/** "Hours" for sleep values: 7.5 -> "7h 30m". */
export function hoursText(hours: number): string {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}m`;
}

/** Display text for a value of a metric (sleep in h/m, everything else number + unit). */
export function metricValue(metric: string, value: number, dp: number, unit: string): string {
  return metric === "sleep" ? hoursText(value) : withUnit(value, dp, unit);
}

export type RangeKey = "7d" | "30d" | "90d" | "custom";
export const RANGE_OPTIONS = [
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" },
  { value: "custom", label: "Custom" },
] as const;
