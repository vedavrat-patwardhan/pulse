"use client";

import { Droplets, Undo2 } from "lucide-react";
import { Button } from "@/components/button";
import type { WaterLogView } from "@/modules/nutrition/types";
import { fmt0 } from "./format";
import { useWater } from "./use-water";

const AMOUNTS = [150, 250, 500] as const;

/**
 * Compact water quick-add for the Today screen: +150 / +250 / +500, optimistic, with Undo for the
 * last log. `logs` are the day's live water logs (getNutritionDay(...).water.logs).
 */
export function WaterQuickAdd({
  logs,
  targetMl,
  className = "",
}: {
  logs: WaterLogView[];
  targetMl: number | null;
  className?: string;
}) {
  const water = useWater(logs);
  const swallow = (p: Promise<void>) => void p.catch(() => undefined);

  return (
    <section aria-label="Water" className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-1.5 text-[12px] font-medium tracking-wide text-muted-foreground uppercase">
          <Droplets aria-hidden className="size-3.5" /> Water
        </h2>
        <p className="text-[13px] text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">{fmt0(water.totalMl)}</span>
          {targetMl ? ` / ${fmt0(targetMl)}` : ""} ml
        </p>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {AMOUNTS.map((ml) => (
          <Button key={ml} variant="secondary" className="min-h-11" onClick={() => swallow(water.log(ml))}>
            +{ml}
          </Button>
        ))}
        {water.logs.length > 0 && (
          <Button variant="ghost" className="min-h-11" icon={<Undo2 aria-hidden className="size-4" />} onClick={() => swallow(water.undoLast())}>
            Undo
          </Button>
        )}
      </div>
      <p className="mt-2 text-[12px] text-muted-foreground">Drink to thirst; adjust your target any time.</p>
    </section>
  );
}
