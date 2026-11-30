"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { startVacationAction, updateVacationAction } from "@/app/(app)/me/vacation/actions";
import { Button } from "@/components/button";
import { DateRangePicker, type DateRange } from "@/components/date-range-picker";
import { Textarea } from "@/components/textarea";
import { toast } from "@/components/toast-stack";
import { dateToLocalDate, localDateToDate } from "../plan/plan-logic";
import { daysLabel, type VacationDto } from "./vacation-logic";

/** Add (no `vacation`) or edit one vacation. A fresh id is made once per form so a retried save is idempotent. */
export function VacationForm({ vacation, onDone }: { vacation: VacationDto | null; onDone: () => void }) {
  const router = useRouter();
  const [id] = useState(() => uuidv7());
  const [range, setRange] = useState<DateRange | null>(
    vacation ? { start: localDateToDate(vacation.startDate), end: localDateToDate(vacation.endDate) } : null,
  );
  const [note, setNote] = useState(vacation?.note ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!range) {
      setError("Choose the first and last day of your vacation.");
      return;
    }
    setPending(true);
    setError(null);
    const startDate = dateToLocalDate(range.start);
    const endDate = dateToLocalDate(range.end);
    const res = vacation
      ? await updateVacationAction({ id: vacation.id, baseVersion: vacation.version, patch: { startDate, endDate, note: note.trim() || null } })
      : await startVacationAction({ id, startDate, endDate, note: note.trim() || null });
    setPending(false);
    if (res.ok) {
      toast.success(vacation ? "Vacation updated" : "Vacation added");
      router.refresh();
      onDone();
    } else if (res.code === "conflict") {
      toast("Changed elsewhere, refreshed");
      router.refresh();
      onDone();
    } else setError(res.error);
  };

  return (
    <div className="space-y-5 pb-2">
      <div className="space-y-2">
        <p className="text-[12.5px] text-muted-foreground">Dates (first and last day, both included)</p>
        <DateRangePicker value={range} onValueChange={setRange} presets={[]} placeholder="Pick your dates" aria-label="Vacation dates" />
        {range && <p className="text-[12.5px] text-muted-foreground">{daysLabel({ startDate: dateToLocalDate(range.start), endDate: dateToLocalDate(range.end) })}</p>}
      </div>
      <Textarea label="Note (optional)" value={note} onValueChange={setNote} maxLength={300} minRows={2} maxRows={4} placeholder="Where you're going, or why" />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-[12.5px] text-muted-foreground">
        During a vacation you get no reminders, no routine is planned for those days, and they aren&apos;t counted as missed. Anything you log still counts.
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button loading={pending} statusLabels={{ pending: "Saving" }} onClick={save}>
          {vacation ? "Save changes" : "Add vacation"}
        </Button>
      </div>
    </div>
  );
}
