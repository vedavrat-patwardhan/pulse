"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { uuidv7 } from "uuidv7";
import { deleteSleepLogAction, upsertSleepLogAction } from "@/app/(app)/me/sleep/actions";
import { mutate } from "@/offline/mutate";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { RatingInput } from "@/components/rating-input";
import { Sheet } from "@/components/sheet";
import { StepperInput } from "@/components/stepper-input";
import { Textarea } from "@/components/textarea";
import { TimePicker } from "@/components/time-picker";
import { toast } from "@/components/toast-stack";
import { formatMinute } from "@/lib/time";
import type { SleepNight } from "@/modules/sleep";
import { formatDuration, resolveSleepMinutes } from "@/modules/sleep/domain/sleep";
import { hhmmToMinutes } from "../onboarding/form-model";

const BTN = "min-h-11";

export type SleepSheetDefaults = { bedMinute: number | null; wakeMinute: number | null };

export type SleepSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The night being edited; null/undefined logs a new one. */
  initial?: SleepNight | null;
  /** Wake date a new night starts on (normally today in the user's timezone). */
  wakeDate: string;
  /** Today in the user's timezone: the latest date that can be logged. */
  today: string;
  /** Planned bed/wake from settings; prefill for a new night. */
  defaults: SleepSheetDefaults;
  /** Logged nights by wake date: picking a date that already has one edits it instead of replacing it silently. */
  knownNights?: Readonly<Record<string, SleepNight>>;
  onSaved?: (night: SleepNight) => void;
  onDeleted?: (id: string) => void;
};

const clock = (minute: number | null | undefined) => (minute == null ? null : formatMinute(minute));

/** Duration the server will derive: (onset ?? bedtime) to wake. null while times are incomplete. */
function previewMinutes(bed: string | null, onset: string | null, wake: string | null): number | null {
  const b = hhmmToMinutes(bed);
  const w = hhmmToMinutes(wake);
  if (b === null || w === null) return null;
  const o = hhmmToMinutes(onset);
  const r = resolveSleepMinutes({ bedtimeMinute: b, onsetMinute: o, wakeMinute: w });
  const minutes = w - (r.onset ?? r.bedtime);
  return minutes > 0 ? minutes : null;
}

function SleepForm({
  wakeDate,
  existing,
  defaults,
  onClose,
  onSaved,
  onDeleted,
}: {
  wakeDate: string;
  existing: SleepNight | null;
  defaults: SleepSheetDefaults;
  onClose: () => void;
  onSaved?: (night: SleepNight) => void;
  onDeleted?: (id: string) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [newId] = useState(() => uuidv7());
  const [bed, setBed] = useState<string | null>(clock(existing?.bedtimeMinute ?? defaults.bedMinute));
  const [onset, setOnset] = useState<string | null>(clock(existing?.onsetMinute));
  const [wake, setWake] = useState<string | null>(clock(existing?.wakeMinute ?? defaults.wakeMinute));
  const [awakenings, setAwakenings] = useState<number | null>(existing?.awakenings ?? null);
  const [quality, setQuality] = useState<number | null>(existing?.quality ?? null);
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const minutes = previewMinutes(bed, onset, wake);

  const settle = (res: { ok: false; error: string; code?: string }) => {
    if (res.code === "conflict") {
      toast("Changed elsewhere, refreshed");
      router.refresh();
      onClose();
    } else setError(res.error);
  };

  const save = () => {
    if (!bed || !wake) return setError("Choose a bedtime and a wake time.");
    setError(null);
    startTransition(async () => {
      try {
        const input = {
          id: existing?.id ?? newId,
          wakeDate,
          bedtime: bed,
          onset: onset || null,
          wake,
          awakenings,
          quality,
          notes: notes.trim() || null,
          baseVersion: existing?.version,
        };
        const res = await mutate({ name: "sleep.upsert", payload: input, fallback: undefined }, () => upsertSleepLogAction(input));
        if (!res.ok) return settle(res);
        if (!res.queued) toast(existing ? "Sleep updated" : "Sleep logged", { type: "success" });
        if (res.data) onSaved?.(res.data);
        onClose();
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  };

  const remove = () => {
    if (!existing) return;
    startTransition(async () => {
      try {
        const res = await deleteSleepLogAction({ id: existing.id, baseVersion: existing.version });
        if (!res.ok) return settle(res);
        toast("Sleep entry deleted");
        onDeleted?.(existing.id);
        onClose();
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  };

  return (
    <div className="space-y-5 pb-2">
      <div className="grid grid-cols-2 gap-3">
        <TimePicker label="Bedtime" value={bed} onValueChange={setBed} minuteStep={5} />
        <TimePicker label="Wake time" value={wake} onValueChange={setWake} minuteStep={5} />
      </div>
      <TimePicker
        label="Fell asleep (optional)"
        value={onset}
        onValueChange={setOnset}
        minuteStep={5}
        hint="If you lay awake first, add when you actually dropped off."
      />
      <p className="px-1 text-[13px] text-muted-foreground tabular-nums" aria-live="polite">
        {minutes === null ? "Duration shows once both times are set." : `Sleep ≈ ${formatDuration(minutes)}`}
      </p>

      <div className="space-y-1.5">
        <p className="px-1 text-[13px] font-medium">Awakenings</p>
        {awakenings === null ? (
          <Button variant="secondary" className={BTN} onClick={() => setAwakenings(0)}>
            Add number of awakenings
          </Button>
        ) : (
          <div className="flex items-center gap-2">
            <StepperInput label="Awakenings" variant="field" value={awakenings} min={0} max={50} step={1} onValueChange={setAwakenings} />
            <Button variant="ghost" className={BTN} onClick={() => setAwakenings(null)}>
              Clear
            </Button>
          </div>
        )}
      </div>

      <RatingInput label="Quality" value={quality} onValueChange={setQuality} max={5} clearable />

      <Textarea label="Notes (optional)" value={notes} onValueChange={setNotes} maxLength={1000} minRows={2} maxRows={5} />

      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {existing ? (
          confirmDelete ? (
            <div className="flex items-center gap-2">
              <Button variant="destructive" className={BTN} loading={pending} onClick={remove}>
                Delete night
              </Button>
              <Button variant="ghost" className={BTN} onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button variant="ghost" className={BTN} onClick={() => setConfirmDelete(true)}>
              Delete…
            </Button>
          )
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <Button variant="ghost" className={BTN} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" className={BTN} loading={pending} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Log or edit one night of sleep. Reusable from any screen: Today passes its own wakeDate/defaults. */
export function SleepSheet({ open, onOpenChange, initial = null, wakeDate, today, defaults, knownNights, onSaved, onDeleted }: SleepSheetProps) {
  const [date, setDate] = useState(initial?.wakeDate ?? wakeDate);
  // A fresh form (and date) each time the sheet opens; adjusting state during render avoids an effect.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSession((s) => s + 1);
      setDate(initial?.wakeDate ?? wakeDate);
    }
  }

  const existing = date === initial?.wakeDate ? initial : (knownNights?.[date] ?? null);
  const close = () => onOpenChange(false);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side="bottom"
      title={existing ? "Edit sleep" : "Log sleep"}
      description="Sleep belongs to the day you woke up."
    >
      <div className="space-y-5">
        <DatePicker label="Woke up on" value={date} onValueChange={(v) => v && setDate(v)} max={today} weekStartsOn={1} />
        <SleepForm
          key={`${session}:${date}:${existing?.version ?? "new"}`}
          wakeDate={date}
          existing={existing}
          defaults={defaults}
          onClose={close}
          onSaved={onSaved}
          onDeleted={onDeleted}
        />
      </div>
    </Sheet>
  );
}
