"use client";

import { Bandage, Check, CheckCheck, Droplets, Footprints, HeartPulse, Moon, Play, Plus, Utensils } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { MEAL_LABEL, type MealType } from "@/modules/nutrition/domain/nutrition";
import type { ActivityOps } from "../activity/use-activity-ops";
import type { ActivityView } from "./activity-model";
import { mealLogHref, type QuickLogFlags } from "./today-model";
import type { useWater } from "../nutrition/use-water";

const BTN = "min-h-11 shrink-0";

type Water = Pick<ReturnType<typeof useWater>, "log" | "undoLast">;

/**
 * One tap each: water, the meal nearest now, check-in, sleep, steps and pain, plus Start next /
 * Done now / Add activity. Scrolls sideways on a phone instead of wrapping into a tall block.
 */
export function QuickLog({
  date,
  next,
  flags,
  ops,
  water,
  meal,
  checkInDone,
  onAdd,
  onCheckIn,
  onSleep,
  onSteps,
  onPain,
}: {
  date: string;
  next: ActivityView | null;
  flags: QuickLogFlags;
  ops: ActivityOps;
  water: Water;
  meal: MealType;
  checkInDone: boolean;
  onAdd: () => void;
  onCheckIn: () => void;
  onSleep: () => void;
  onSteps: () => void;
  onPain: () => void;
}) {
  const router = useRouter();
  // The toast's Undo outlives this render: it reads the latest list of logs, not the one it was created with.
  const waterRef = useRef(water);
  useEffect(() => {
    waterRef.current = water;
  });

  const addWater = (ml: number) => {
    water.log(ml).then(
      () =>
        toast(`Added ${ml} ml of water`, {
          duration: 5000,
          action: { label: "Undo", onClick: () => void waterRef.current.undoLast().catch(() => undefined) },
        }),
      () => undefined, // already toasted by the hook
    );
  };

  return (
    <section aria-label="Quick log">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Quick log</h2>
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
        {flags.startNext && next && (
          <Button variant="secondary" className={BTN} icon={<Play aria-hidden className="size-4" />} onClick={() => void ops.start(next)}>
            Start next
          </Button>
        )}
        {flags.doneNow && next && (
          <Button variant="secondary" className={BTN} icon={<Check aria-hidden className="size-4" />} onClick={() => void ops.completeNow(next)}>
            Done now
          </Button>
        )}
        {flags.water && (
          <>
            <Button variant="secondary" className={BTN} icon={<Droplets aria-hidden className="size-4" />} onClick={() => addWater(250)}>
              +250 ml
            </Button>
            <Button variant="secondary" className={BTN} icon={<Droplets aria-hidden className="size-4" />} onClick={() => addWater(500)}>
              +500 ml
            </Button>
          </>
        )}
        {flags.meal && (
          <Button variant="secondary" className={BTN} icon={<Utensils aria-hidden className="size-4" />} onClick={() => router.push(mealLogHref(meal, date))}>
            {MEAL_LABEL[meal]}
          </Button>
        )}
        {flags.checkIn && (
          <Button
            variant="secondary"
            className={BTN}
            icon={checkInDone ? <CheckCheck aria-hidden className="size-4 text-success" /> : <HeartPulse aria-hidden className="size-4" />}
            onClick={onCheckIn}
          >
            {checkInDone ? "Check-in done" : "Check-in"}
          </Button>
        )}
        {flags.sleep && (
          <Button variant="secondary" className={BTN} icon={<Moon aria-hidden className="size-4" />} onClick={onSleep}>
            Sleep
          </Button>
        )}
        {flags.steps && (
          <Button variant="secondary" className={BTN} icon={<Footprints aria-hidden className="size-4" />} onClick={onSteps}>
            Steps
          </Button>
        )}
        {flags.pain && (
          <Button variant="secondary" className={BTN} icon={<Bandage aria-hidden className="size-4" />} onClick={onPain}>
            Pain
          </Button>
        )}
        <Button variant="secondary" className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={onAdd}>
          Add activity
        </Button>
      </div>
      {flags.startNext && next && <p className="mt-2 text-[12.5px] text-muted-foreground">Start next and Done now apply to {next.title}.</p>}
    </section>
  );
}
