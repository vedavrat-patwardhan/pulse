"use client";

import { useState } from "react";
import { createDefaultProgrammeAction } from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { toast } from "@/components/toast-stack";
import { isLocalDate, weekdayOf } from "@/lib/local-date";
import { useTrainAction } from "./use-train-action";

export function StartProgrammeCard({ defaultStart }: { defaultStart: string }) {
  const [date, setDate] = useState<string | null>(defaultStart);
  const [error, setError] = useState<string | null>(null);
  const { run, pending } = useTrainAction();

  const start = async () => {
    if (!date || !isLocalDate(date)) return setError("Pick a start date.");
    if (weekdayOf(date) !== 1) return setError("The programme starts on a Monday.");
    setError(null);
    const id = await run(() => createDefaultProgrammeAction({ startDate: date }), { refresh: true });
    if (id) toast("Programme started");
  };

  return (
    <section aria-label="Start the programme" className="rounded-[10px] border border-border bg-card p-5">
      <h2 className="font-display text-[22px] leading-tight">Start the 16-week programme</h2>
      <p className="mt-1 max-w-prose text-[14px] text-muted-foreground">
        Three full-body sessions, two gentle run-walk sessions and one yoga and recovery day each week, with a lighter week every fourth week.
        You can edit the exercises afterwards.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <DatePicker label="Start on a Monday" value={date} onValueChange={(v) => { setDate(v); setError(null); }} error={error ?? undefined} className="sm:w-64" />
        <Button className="min-h-11" loading={pending} onClick={() => void start()}>
          Start programme
        </Button>
      </div>
    </section>
  );
}
