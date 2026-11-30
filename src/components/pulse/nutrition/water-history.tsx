"use client";

import { Undo2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import type { WaterHistoryDay, WaterLogView } from "@/modules/nutrition/types";
import { fmt0, timeOfDay } from "./format";
import { useWater } from "./use-water";

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** 30-day bars (days without logs are gaps, not zero) with the target line, plus today's timeline with undo. */
export function WaterHistoryView({
  history,
  logs,
  targetMl,
  tz,
}: {
  history: WaterHistoryDay[];
  logs: WaterLogView[];
  targetMl: number | null;
  tz: string;
}) {
  const water = useWater(logs);
  const todayDate = history[history.length - 1]?.date;
  const data = history.map((h) => ({
    date: h.date,
    ml: h.date === todayDate ? (water.logs.length ? water.totalMl : null) : h.totalMl,
  }));
  const withData = data.filter((d) => d.ml !== null).length;
  const max = Math.max(targetMl ?? 0, ...data.map((d) => d.ml ?? 0), 500);

  return (
    <div className="space-y-8">
      <section aria-label="Daily water totals">
        <p className="text-[13px] text-muted-foreground tabular-nums">
          {withData} of {data.length} days with logs{targetMl ? ` · target ${fmt0(targetMl)} ml` : ""}
        </p>
        {withData === 0 ? (
          <EmptyState scene="inbox" title="No water logged yet" description="Log from the Nutrition screen or the Today quick row. Days you skip show as gaps, not zero." className="mt-4" />
        ) : (
          <div className="mt-3 h-64 w-full" role="img" aria-label={`Water per day for the last ${data.length} days`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="date" tickFormatter={dayLabel} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis domain={[0, Math.ceil(max / 500) * 500]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickLine={false} axisLine={false} width={44} />
                <Tooltip
                  cursor={{ fill: "var(--muted)" }}
                  contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                  labelFormatter={(v) => dayLabel(String(v))}
                  formatter={(v) => [`${fmt0(Number(v))} ml`, "Water"]}
                />
                {targetMl && <ReferenceLine y={targetMl} stroke="var(--chart-3)" strokeDasharray="4 3" label={{ value: "Target", position: "insideTopRight", fontSize: 11, fill: "var(--muted-foreground)" }} />}
                <Bar dataKey="ml" fill="var(--chart-1)" radius={[3, 3, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section aria-label="Today's water log">
        <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Today</h2>
        {water.logs.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing logged today. Drink to thirst; adjust your target any time.</p>
        ) : (
          <ul className="mt-2">
            {[...water.logs].reverse().map((l) => (
              <li key={l.id} className="flex min-h-12 items-center gap-3 border-b border-border py-2">
                <span className="w-14 text-[13px] text-muted-foreground tabular-nums">{timeOfDay(l.loggedAt, tz)}</span>
                <span className="flex-1 text-[15px] font-medium tabular-nums">{fmt0(l.amountMl)} ml</span>
                <Button variant="ghost" size="sm" icon={<Undo2 aria-hidden className="size-4" />} onClick={() => void water.undo(l.id).catch(() => undefined)}>
                  Undo
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[13px] text-muted-foreground tabular-nums">Total today: {fmt0(water.totalMl)} ml</p>
      </section>
    </div>
  );
}
