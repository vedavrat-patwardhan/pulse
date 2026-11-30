"use client";

import { Check, Play, Plus } from "lucide-react";
import { Button } from "@/components/button";
import type { ActivityOps } from "../activity/use-activity-ops";
import type { ActivityView } from "./activity-model";

/** Only actions that work today. Water, meals and check-ins arrive with their own phases. */
export function QuickLog({
  next,
  isToday,
  ops,
  onAdd,
}: {
  next: ActivityView | null;
  isToday: boolean;
  ops: ActivityOps;
  onAdd: () => void;
}) {
  return (
    <section aria-label="Quick log">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Quick log</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {isToday && next && (
          <>
            <Button variant="secondary" className="min-h-11" icon={<Play aria-hidden className="size-4" />} onClick={() => void ops.start(next)}>
              Start next
            </Button>
            <Button variant="secondary" className="min-h-11" icon={<Check aria-hidden className="size-4" />} onClick={() => void ops.completeNow(next)}>
              Done now
            </Button>
          </>
        )}
        <Button variant="secondary" className="min-h-11" icon={<Plus aria-hidden className="size-4" />} onClick={onAdd}>
          Add activity
        </Button>
      </div>
      {isToday && next && (
        <p className="mt-2 text-[12.5px] text-muted-foreground">Applies to {next.title}.</p>
      )}
    </section>
  );
}
