"use client";

import { Check, SkipForward } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/button";
import { Sheet } from "@/components/sheet";
import { formatMinute } from "@/lib/time";
import type { OverdueAction } from "@/modules/day/domain/overdue";
import { CATEGORY_LABEL, type Category } from "../category-meta";
import type { ActivityView } from "../today/activity-model";
import { useMediaQuery } from "../today/use-clock";
import type { ActivityOps } from "./use-activity-ops";

type Choices = Record<string, OverdueAction>;

function Form({
  date,
  items,
  ops,
  close,
}: {
  date: string;
  items: ActivityView[];
  ops: ActivityOps;
  close: () => void;
}) {
  const [choices, setChoices] = useState<Choices>({});
  const [busy, setBusy] = useState(false);

  const chosen = items.filter((a) => choices[a.id]);
  const doneCount = chosen.filter((a) => choices[a.id] === "done").length;
  const skipCount = chosen.length - doneCount;

  const set = (id: string, action: OverdueAction) => setChoices((c) => ({ ...c, [id]: action }));
  const setAll = (action: OverdueAction) => setChoices(Object.fromEntries(items.map((a) => [a.id, action])));

  const apply = async () => {
    if (chosen.length === 0) return;
    setBusy(true);
    const ok = await ops.resolveOverdue(
      date,
      chosen.map((activity) => ({ activity, action: choices[activity.id] as OverdueAction })),
    );
    setBusy(false);
    if (ok) close();
  };

  return (
    <div className="space-y-4 pt-1">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" className="min-h-11" icon={<Check aria-hidden className="size-4" />} onClick={() => setAll("done")}>
          Mark all done
        </Button>
        <Button variant="secondary" className="min-h-11" icon={<SkipForward aria-hidden className="size-4" />} onClick={() => setAll("skip")}>
          Skip all
        </Button>
      </div>

      <ul className="divide-y divide-border border-y border-border">
        {items.map((a) => {
          const choice = choices[a.id];
          return (
            <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
              <div>
                <p className="text-[15px] leading-snug">{a.title}</p>
                <p className="text-[12.5px] text-muted-foreground tabular-nums">
                  {CATEGORY_LABEL[a.category as Category]} · planned {formatMinute(a.plannedStartMinute)}–{formatMinute(a.plannedEndMinute)}
                </p>
              </div>
              <div role="group" aria-label={`${a.title}: done or skipped`} className="flex shrink-0 gap-1.5">
                <Button
                  variant={choice === "done" ? "primary" : "secondary"}
                  className="min-h-11 min-w-14 px-3"
                  aria-pressed={choice === "done"}
                  onClick={() => set(a.id, "done")}
                >
                  Done
                </Button>
                <Button
                  variant={choice === "skip" ? "primary" : "secondary"}
                  className="min-h-11 min-w-14 px-3"
                  aria-pressed={choice === "skip"}
                  onClick={() => set(a.id, "skip")}
                >
                  Skip
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <p aria-live="polite" className="text-[13px] text-muted-foreground">
        {chosen.length === 0
          ? "Choose Done or Skip for each activity. Anything you leave stays as it is."
          : `${doneCount} marked done, ${skipCount} skipped. “Done” records the planned time.`}
      </p>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="min-h-11" onClick={close}>
          Cancel
        </Button>
        <Button type="button" variant="primary" className="min-h-11" disabled={chosen.length === 0} loading={busy} onClick={() => void apply()}>
          {chosen.length > 0 ? `Apply to ${chosen.length}` : "Apply"}
        </Button>
      </div>
    </div>
  );
}

/** Catch-up: review the earlier activities that were never logged and mark each done or skipped. */
export function CatchUpSheet({
  open,
  onOpenChange,
  date,
  items,
  ops,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  items: ActivityView[];
  ops: ActivityOps;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side={desktop ? "right" : "bottom"}
      title="Earlier activities"
      description="These were planned for earlier today and never logged."
    >
      {({ close }) => <Form date={date} items={items} ops={ops} close={close} />}
    </Sheet>
  );
}
