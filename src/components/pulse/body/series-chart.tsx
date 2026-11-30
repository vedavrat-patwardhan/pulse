"use client";

import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toLocalParts, localDateLabel, type ChartPoint } from "./body-model";

type Props = {
  points: ChartPoint[];
  /** "YYYY-MM-DD" bounds of the visible window; the x axis spans it so missing days stay empty. */
  from: string;
  to: string;
  tz: string;
  /** Formats a value with its unit for ticks and the tooltip. */
  format: (v: number) => string;
  /** Draws the 7-day average line (entries stay as dots). */
  showRolling: boolean;
  /** Accessible name of the chart, which also carries the text summary. */
  summary: string;
};

const dayStart = (date: string) => new Date(`${date}T00:00:00Z`).getTime();
const DAY = 86_400_000;

/**
 * Entries as dots and, when asked, a 7-day average line. Both are numeric-time charts, so days with no
 * entry are empty space, and the average is null (a break in the line) where it has fewer than 4 entries.
 */
export function SeriesChart({ points, from, to, tz, format, showRolling, summary }: Props) {
  // Pad the window by a day each side so edge points aren't clipped; render in the user's timezone.
  const domain: [number, number] = [dayStart(from) - DAY / 2, dayStart(to) + DAY * 1.5];
  const tick = (t: number) => localDateLabel(toLocalParts(new Date(t).toISOString(), tz).date).replace(/ \d{4}$/, "");

  return (
    <div role="img" aria-label={summary} className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height: 224 }}>
        <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={domain}
            tickCount={5}
            tickFormatter={tick}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            stroke="var(--border)"
          />
          <YAxis
            width={52}
            domain={[(min: number) => Math.floor(min - 1), (max: number) => Math.ceil(max + 1)]}
            tickFormatter={(v: number) => format(v)}
            tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
            stroke="var(--border)"
          />
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as ChartPoint | undefined) : undefined;
              if (!p) return null;
              return (
                <div className="rounded-md border border-border bg-card px-3 py-2 text-xs shadow-sm">
                  <p className="font-medium tabular-nums">{format(p.value)}</p>
                  {showRolling && p.rolling !== null && <p className="text-muted-foreground tabular-nums">7-day average {format(p.rolling)}</p>}
                  <p className="text-muted-foreground">{localDateLabel(toLocalParts(new Date(p.t).toISOString(), tz).date)}</p>
                </div>
              );
            }}
          />
          {showRolling && (
            <Line dataKey="rolling" stroke="var(--chart-1)" strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
          )}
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
