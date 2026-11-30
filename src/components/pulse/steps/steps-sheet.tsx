"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteStepsAction, upsertStepsAction } from "@/app/(app)/me/steps/actions";
import { mutate } from "@/offline/mutate";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { Sheet } from "@/components/sheet";
import { StepperInput } from "@/components/stepper-input";
import { toast } from "@/components/toast-stack";
import type { StepDay } from "@/modules/steps";
import { formatCount } from "../me/date-label";

const BTN = "min-h-11";
const FORMAT = { maximumFractionDigits: 0 } as const;

export type StepsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Date a new entry starts on (normally today in the user's timezone). */
  date: string;
  /** Latest date that can be logged: today in the user's timezone. */
  today: string;
  /** Daily target, shown as a hint. */
  target: number | null;
  /** Logged days by date: picking one edits its value. */
  knownDays?: Readonly<Record<string, StepDay>>;
  onSaved?: (day: StepDay) => void;
  onDeleted?: (date: string) => void;
};

function StepsForm({
  date,
  existing,
  target,
  onClose,
  onSaved,
  onDeleted,
}: {
  date: string;
  existing: StepDay | null;
  target: number | null;
  onClose: () => void;
  onSaved?: (day: StepDay) => void;
  onDeleted?: (date: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [steps, setSteps] = useState(existing?.steps ?? 0);
  // A new entry starts at 0 only as a stepper origin: it can't be saved until the user sets a value.
  const [touched, setTouched] = useState(existing !== null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const settle = (res: { ok: false; error: string; code?: string }) => {
    if (res.code === "conflict") {
      toast("Changed elsewhere, refreshed");
      router.refresh();
      onClose();
    } else setError(res.error);
  };

  const save = () => {
    setError(null);
    startTransition(async () => {
      try {
        const input = { localDate: date, steps, source: "manual", baseVersion: existing?.source === "manual" ? (existing.version ?? undefined) : undefined };
        const res = await mutate({ name: "steps.upsert", payload: input, fallback: undefined }, () => upsertStepsAction(input));
        if (!res.ok) return settle(res);
        if (!res.queued) toast("Steps saved", { type: "success" });
        if (res.data) onSaved?.(res.data);
        onClose();
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  };

  const remove = () => {
    startTransition(async () => {
      try {
        const res = await deleteStepsAction({ localDate: date, source: "manual" });
        if (!res.ok) return settle(res);
        toast("Steps entry removed");
        onDeleted?.(date);
        onClose();
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  };

  return (
    <div className="space-y-5 pb-2">
      <div>
        <StepperInput
          label="Steps"
          variant="field"
          value={steps}
          min={0}
          max={200_000}
          step={500}
          largeStep={5000}
          unit="steps"
          format={FORMAT}
          onValueChange={(v) => {
            setSteps(v);
            setTouched(true);
          }}
        />
        <p className="mt-2 px-1 text-[12.5px] text-muted-foreground">
          Use the total from your phone or watch. Tap the number to type an exact count.
          {target != null && ` Your target is ${formatCount(target)}.`}
        </p>
      </div>

      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {existing ? (
          confirmDelete ? (
            <div className="flex items-center gap-2">
              <Button variant="destructive" className={BTN} loading={pending} onClick={remove}>
                Remove entry
              </Button>
              <Button variant="ghost" className={BTN} onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button variant="ghost" className={BTN} onClick={() => setConfirmDelete(true)}>
              Remove…
            </Button>
          )
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Button variant="ghost" className={BTN} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" className={BTN} loading={pending} disabled={!touched} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Enter or correct one day's manual step count. Reusable from any screen. */
export function StepsSheet({ open, onOpenChange, date: initialDate, today, target, knownDays, onSaved, onDeleted }: StepsSheetProps) {
  const [date, setDate] = useState(initialDate);
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSession((s) => s + 1);
      setDate(initialDate);
    }
  }

  const known = knownDays?.[date];
  const existing = known && known.steps !== null ? known : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} side="bottom" title={existing ? "Edit steps" : "Log steps"} description="Enter the day's total.">
      <div className="space-y-5">
        <DatePicker label="Day" value={date} onValueChange={(v) => v && setDate(v)} max={today} weekStartsOn={1} />
        <StepsForm
          key={`${session}:${date}:${existing?.version ?? "new"}`}
          date={date}
          existing={existing}
          target={target}
          onClose={() => onOpenChange(false)}
          onSaved={onSaved}
          onDeleted={onDeleted}
        />
      </div>
    </Sheet>
  );
}
