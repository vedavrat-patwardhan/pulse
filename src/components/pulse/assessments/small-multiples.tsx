"use client";

import { MiniSeriesChart } from "../insights/charts";

export type MultipleItem = { test: string; label: string; unit: string; points: Array<{ label: string; value: number | null }> };

/** One small chart per test across checkpoints; a checkpoint without a result is a gap, not a zero. */
export function SmallMultiples({ items }: { items: MultipleItem[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {items.map((it) => {
        const done = it.points.filter((p) => p.value !== null).length;
        return (
          <figure key={it.test} className="rounded-[12px] border border-border bg-card p-3">
            <figcaption className="text-[13px] font-medium">
              {it.label} <span className="font-normal text-muted-foreground">({it.unit})</span>
              <span className="block text-[12px] font-normal text-muted-foreground">{done} of {it.points.length} checkpoints with a result</span>
            </figcaption>
            <MiniSeriesChart points={it.points} unit={it.unit} summary={`${it.label} across checkpoints. ${done} of ${it.points.length} with a result.`} />
          </figure>
        );
      })}
    </div>
  );
}
