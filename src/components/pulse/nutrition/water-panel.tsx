"use client";

import { Droplets } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { LiquidLog } from "@/components/liquid-log";
import { StepperInput } from "@/components/stepper-input";
import type { WaterLogView } from "@/modules/nutrition/types";
import { fmt0 } from "./format";
import { useWater } from "./use-water";

const GUIDE_ML = 2500;

/** The water vessel with +150 / +500 / Custom chips. The vessel's own button logs 250 ml and undoes the last log. */
export function WaterPanel({ logs, targetMl }: { logs: WaterLogView[]; targetMl: number | null }) {
  const water = useWater(logs);
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState(300);
  const swallow = (p: Promise<void>) => void p.catch(() => undefined);

  return (
    <section aria-label="Water" className="space-y-3">
      <LiquidLog
        title="Water"
        icon={<Droplets aria-hidden className="size-4" />}
        value={water.totalMl}
        goal={targetMl ?? GUIDE_ML}
        step={250}
        unit="ml"
        onLog={(ml) => water.log(ml)}
        onUndo={() => water.undoLast()}
        className="min-h-44"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" className="min-h-11" onClick={() => swallow(water.log(150))}>
          +150
        </Button>
        <Button variant="secondary" className="min-h-11" onClick={() => swallow(water.log(500))}>
          +500
        </Button>
        <Button variant="secondary" className="min-h-11" onClick={() => setCustom(true)}>
          Custom
        </Button>
        <Link href="/nutrition/water" className="ml-auto text-[13px] font-medium text-primary hover:underline">
          History
        </Link>
      </div>
      <p className="text-[12.5px] text-muted-foreground">
        {targetMl ? `Target ${fmt0(targetMl)} ml. ` : `No water target set; the vessel shows ${fmt0(GUIDE_ML)} ml as a guide. `}
        Drink to thirst; adjust your target any time.
      </p>
      <Dialog open={custom} onOpenChange={setCustom} size="sm" title="Add water" description="Between 1 and 3,000 ml.">
        <div className="space-y-4">
          <StepperInput label="Amount" unit="ml" value={amount} onValueChange={setAmount} min={50} max={3000} step={50} largeStep={250} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCustom(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                swallow(water.log(amount));
                setCustom(false);
              }}
            >
              Add {fmt0(amount)} ml
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
