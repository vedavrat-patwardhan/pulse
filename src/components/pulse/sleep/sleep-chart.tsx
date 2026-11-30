"use client";

import { Bar, BarChart, CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDuration } from "@/modules/sleep/domain/sleep";
import type { ChartPoint, RangeDays } from "./sleep-logic";

const COLOR = { within: "var(--chart-1)", off: "var(--chart-3)", none: "var(--chart-2)" };

function SleepTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: ChartPoint }> }) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-[12.5px] text-popover-foreground shadow-sm">
      <p className="font-medium">{point.full}</p>
      <p className="tabular-nums text-muted-foreground">{point.minutes === null ? "Not logged" : formatDuration(point.minutes)}</p>
    </div>
  );
}

/** Nightly duration bars in hours. Missing nights are gaps; the target band is shaded behind the bars. */
export function SleepChart({
  points,
  range,
  targetMinMin,
  targetMaxMin,
}: {
  points: ChartPoint[];
  range: RangeDays;
  targetMinMin: number | null;
  targetMaxMin: number | null;
}) {
  const hasBand = targetMinMin != null && targetMaxMin != null;
  const top = Math.max(10, Math.ceil(Math.max(0, ...points.map((p) => p.hours ?? 0))) + 1, Math.ceil((targetMaxMin ?? 0) / 60) + 1);
  const logged = points.filter((p) => p.minutes !== null).length;
  const summary = `Nightly sleep duration for the last ${range} days. ${logged} of ${points.length} nights logged.`;

  return (
    <div role="img" aria-label={summary} className="h-52 w-full sm:h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: -18 }} barCategoryGap={range === 7 ? "28%" : "12%"}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          {hasBand && <ReferenceArea y1={targetMinMin / 60} y2={targetMaxMin / 60} fill="var(--chart-1)" fillOpacity={0.1} stroke="none" ifOverflow="hidden" />}
          {!hasBand && targetMinMin != null && <ReferenceLine y={targetMinMin / 60} stroke="var(--chart-1)" strokeDasharray="4 4" />}
          {!hasBand && targetMaxMin != null && <ReferenceLine y={targetMaxMin / 60} stroke="var(--chart-1)" strokeDasharray="4 4" />}
          <XAxis
            dataKey="tick"
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            interval={range === 7 ? 0 : "preserveStartEnd"}
            minTickGap={range === 7 ? 0 : 24}
          />
          <YAxis
            domain={[0, top]}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            width={42}
            tickFormatter={(v: number) => `${v}h`}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          />
          <Tooltip content={<SleepTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.5 }} isAnimationActive={false} />
          <Bar
            dataKey="hours"
            radius={[3, 3, 0, 0]}
            maxBarSize={28}
            isAnimationActive={false}
            shape={(props: unknown) => {
              const p = props as { x: number; y: number; width: number; height: number; payload?: ChartPoint };
              if (!p.height || p.payload?.hours == null) return <g />;
              const fill = p.payload.position === "within" ? COLOR.within : p.payload.position === null ? COLOR.none : COLOR.off;
              return <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={3} fill={fill} />;
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
