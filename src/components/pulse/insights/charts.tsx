"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { dayMonth } from "../me/date-label";
import { metricValue } from "./format";

// Recharts charts for Insights. Every series is one entry per day (or week); a missing value is null,
// which renders as a gap (connectNulls is off and bars are simply absent), never as zero.

export type ChartPoint = { date: string; value: number | null; rolling?: number | null };
type Band = { min: number | null; max: number | null };

const AXIS = { fill: "var(--muted-foreground)", fontSize: 11 } as const;

function domainOf(points: ChartPoint[], band: Band | null, zeroBased: boolean): [number, number] {
  const nums = points.flatMap((p) => [p.value, p.rolling ?? null]).filter((v): v is number => v !== null);
  if (band?.min != null) nums.push(band.min);
  if (band?.max != null) nums.push(band.max);
  if (nums.length === 0) return [0, 1];
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const pad = Math.max((hi - lo) * 0.12, hi === lo ? Math.abs(hi) * 0.05 || 1 : 0);
  return [zeroBased ? 0 : lo - pad, hi + pad];
}

function BandMarks({ band }: { band: Band | null }) {
  if (!band) return null;
  if (band.min !== null && band.max !== null) {
    return <ReferenceArea y1={band.min} y2={band.max} fill="var(--chart-2)" fillOpacity={0.18} stroke="none" ifOverflow="extendDomain" />;
  }
  const y = band.min ?? band.max;
  return y === null ? null : <ReferenceLine y={y} stroke="var(--chart-2)" strokeDasharray="4 3" ifOverflow="extendDomain" />;
}

type Common = {
  points: ChartPoint[];
  metric: string;
  unit: string;
  dp: number;
  band?: Band | null;
  /** Accessible name; also carries a text summary. */
  summary: string;
  height?: number;
};

function Tip({ active, payload, metric, unit, dp }: { active?: boolean; payload?: ReadonlyArray<{ payload?: ChartPoint }>; metric: string; unit: string; dp: number }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-sm">
      <p className="font-medium tabular-nums">{p.value === null ? "No data" : metricValue(metric, p.value, dp, unit)}</p>
      {p.rolling != null && <p className="text-muted-foreground tabular-nums">7-day average {metricValue(metric, p.rolling, dp, unit)}</p>}
      <p className="text-muted-foreground">{dayMonth(p.date)}</p>
    </div>
  );
}

/** Daily readings as dots, with an optional 7-day average line (null where it has fewer than 4 readings). */
export function LineSeriesChart({ points, metric, unit, dp, band = null, summary, height = 208, showRolling = true }: Common & { showRolling?: boolean }) {
  return (
    <div role="img" aria-label={summary} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: height }}>
        <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" tickFormatter={dayMonth} tick={AXIS} stroke="var(--border)" minTickGap={36} />
          <YAxis width={44} domain={domainOf(points, band, false)} tickFormatter={(v: number) => String(Math.round(v * 10) / 10)} tick={AXIS} stroke="var(--border)" />
          <Tooltip cursor={{ stroke: "var(--border)" }} content={(props) => <Tip {...props} metric={metric} unit={unit} dp={dp} />} />
          <BandMarks band={band} />
          {showRolling && <Line dataKey="rolling" stroke="var(--chart-1)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />}
          <Line
            dataKey="value"
            stroke="none"
            dot={{ r: 3, fill: "var(--chart-4)", stroke: "var(--card)", strokeWidth: 1 }}
            activeDot={{ r: 5, fill: "var(--chart-4)" }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One bar per day with data; days without data are empty. A target band is drawn behind the bars. */
export function BarSeriesChart({ points, metric, unit, dp, band = null, summary, height = 208 }: Common) {
  return (
    <div role="img" aria-label={summary} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: height }}>
        <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" tickFormatter={dayMonth} tick={AXIS} stroke="var(--border)" minTickGap={36} />
          <YAxis width={44} domain={domainOf(points, band, true)} tickFormatter={(v: number) => String(Math.round(v * 10) / 10)} tick={AXIS} stroke="var(--border)" />
          <Tooltip cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }} content={(props) => <Tip {...props} metric={metric} unit={unit} dp={dp} />} />
          <BandMarks band={band} />
          <Bar dataKey="value" fill="var(--chart-1)" radius={[2, 2, 0, 0]} isAnimationActive={false} maxBarSize={18} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export type LabelPoint = { label: string; value: number | null };

/** A small line over labelled steps (weeks, assessment checkpoints); a missing step is a gap in the line. */
export function MiniSeriesChart({ points, unit, summary, height = 120 }: { points: LabelPoint[]; unit: string; summary: string; height?: number }) {
  const nums = points.map((p) => p.value).filter((v): v is number => v !== null);
  const lo = nums.length ? Math.min(...nums) : 0;
  const hi = nums.length ? Math.max(...nums) : 1;
  const pad = Math.max((hi - lo) * 0.2, hi === lo ? Math.abs(hi) * 0.1 || 1 : 0);
  return (
    <div role="img" aria-label={summary} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 240, height }}>
        <ComposedChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={AXIS} stroke="var(--border)" interval="preserveStartEnd" minTickGap={12} />
          <YAxis width={40} domain={[lo - pad, hi + pad]} tickFormatter={(v: number) => String(Math.round(v))} tick={AXIS} stroke="var(--border)" />
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as LabelPoint | undefined) : undefined;
              if (!p) return null;
              return (
                <div className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-sm">
                  <p className="font-medium tabular-nums">{p.value === null ? "No result" : `${p.value} ${unit}`}</p>
                  <p className="text-muted-foreground">{p.label}</p>
                </div>
              );
            }}
          />
          <Line dataKey="value" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3, fill: "var(--chart-1)" }} activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
