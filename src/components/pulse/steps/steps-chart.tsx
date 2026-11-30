"use client";

import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCount } from "../me/date-label";
import type { StepsPoint } from "./steps-logic";

function StepsTooltip({ active, payload }: { active?: boolean; payload?: ReadonlyArray<{ payload?: StepsPoint }> }) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-[12.5px] text-popover-foreground shadow-sm">
      <p className="font-medium">{point.full}</p>
      <p className="tabular-nums text-muted-foreground">{point.steps === null ? "Not logged" : `${formatCount(point.steps)} steps`}</p>
    </div>
  );
}

/** Daily step bars vs the target line. Days with nothing logged are gaps, not zero bars. */
export function StepsChart({ points, target }: { points: StepsPoint[]; target: number | null }) {
  const logged = points.filter((p) => p.steps !== null).length;
  const summary = `Daily steps for the last ${points.length} days. ${logged} days logged.${target != null ? ` Target ${formatCount(target)}.` : ""}`;
  return (
    <div role="img" aria-label={summary} className="h-52 w-full sm:h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: -10 }} barCategoryGap="12%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="tick"
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            interval="preserveStartEnd"
            minTickGap={28}
          />
          <YAxis
            allowDecimals={false}
            domain={[0, (max: number) => Math.max(max, target ?? 0, 1000)]}
            tickLine={false}
            axisLine={false}
            width={48}
            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
          />
          <Tooltip content={<StepsTooltip />} cursor={{ fill: "var(--muted)", opacity: 0.5 }} isAnimationActive={false} />
          {target != null && <ReferenceLine y={target} stroke="var(--chart-3)" strokeDasharray="4 4" ifOverflow="extendDomain" />}
          <Bar
            dataKey="steps"
            maxBarSize={20}
            isAnimationActive={false}
            shape={(props: unknown) => {
              const p = props as { x: number; y: number; width: number; height: number; payload?: StepsPoint };
              if (!p.height || p.payload?.steps == null) return <g />;
              return <rect x={p.x} y={p.y} width={p.width} height={p.height} rx={3} fill={p.payload.atTarget ? "var(--chart-1)" : "var(--chart-2)"} />;
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
