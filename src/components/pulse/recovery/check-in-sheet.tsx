"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { saveCheckInAction } from "@/app/(app)/me/recovery/actions";
import { mutate } from "@/offline/mutate";
import { Button } from "@/components/button";
import { SegmentedControl } from "@/components/segmented-control";
import { Sheet } from "@/components/sheet";
import { Textarea } from "@/components/textarea";
import { toast } from "@/components/toast-stack";
import { CHECKIN_SCALES, type CheckInScale } from "@/modules/recovery/domain/checkin";
import type { CheckIn } from "@/modules/recovery";

export const CHECKIN_ROWS: Record<CheckInScale, { label: string; low: string; high: string }> = {
  energy: { label: "Energy", low: "drained", high: "energised" },
  mood: { label: "Mood", low: "low", high: "great" },
  stress: { label: "Stress", low: "calm", high: "very stressed" },
  soreness: { label: "Soreness", low: "none", high: "very sore" },
  fatigue: { label: "Fatigue", low: "fresh", high: "exhausted" },
  motivation: { label: "Motivation", low: "none", high: "fired up" },
  recovery: { label: "How recovered do you feel?", low: "not at all", high: "fully recovered" },
};

const OPTIONS = ["1", "2", "3", "4", "5"].map((v) => ({ value: v, label: v }));

type Answers = Record<CheckInScale, number | null>;
type Form = { answers: Answers; notes: string };

const emptyAnswers = (): Answers =>
  Object.fromEntries(CHECKIN_SCALES.map((s) => [s, null])) as Answers;

// Blank unless an existing check-in for the same day is being edited: never carried over from yesterday.
function initialForm(initial: CheckIn | null | undefined): Form {
  if (!initial) return { answers: emptyAnswers(), notes: "" };
  return {
    answers: Object.fromEntries(CHECKIN_SCALES.map((s) => [s, initial[s]])) as Answers,
    notes: initial.notes ?? "",
  };
}

export type CheckInSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  localDate: string;
  /** Existing check-in for `localDate` when editing; omit for a blank form. */
  initial?: CheckIn | null;
  onSaved?: (checkIn: CheckIn) => void;
  /** Called instead of `onSaved` when the check-in was saved on this device (offline) and will sync later. */
  onQueued?: () => void;
};

export function CheckInSheet({ open, onOpenChange, localDate, initial, onSaved, onQueued }: CheckInSheetProps) {
  const router = useRouter();
  const [form, setForm] = React.useState<Form>(() => initialForm(initial));
  const [wasOpen, setWasOpen] = React.useState(open);
  const [saving, setSaving] = React.useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setForm(initialForm(initial));
  }

  const answered = CHECKIN_SCALES.filter((s) => form.answers[s] !== null).length;

  const save = async () => {
    setSaving(true);
    try {
      const input = {
        localDate,
        ...form.answers,
        notes: form.notes.trim() || null,
        baseVersion: initial?.version,
      };
      const res = await mutate({ name: "checkIn.save", payload: input, fallback: undefined }, () => saveCheckInAction(input));
      if (res.ok) {
        if (res.queued) {
          onOpenChange(false);
          onQueued?.();
        } else {
          toast("Check-in saved", { type: "success" });
          onOpenChange(false);
          if (res.data) onSaved?.(res.data);
        }
      } else if (res.code === "conflict") {
        toast("Changed elsewhere — refreshed");
        router.refresh();
        onOpenChange(false);
      } else toast(res.error, { type: "error" });
    } catch {
      toast("Couldn't reach the server. Try again.", { type: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={initial ? "Edit check-in" : "Daily check-in"}
      description="Answer what you like and skip the rest. Stress, soreness and fatigue: a higher number means worse."
      footer={({ close }) => (
        <div className="flex w-full items-center gap-2">
          <span className="text-[12.5px] text-muted-foreground tabular-nums">{answered} of {CHECKIN_SCALES.length} answered</span>
          <Button variant="ghost" className="ml-auto" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={answered === 0} loading={saving}>
            Save
          </Button>
        </div>
      )}
    >
      <div className="space-y-5">
        {CHECKIN_SCALES.map((scale) => {
          const row = CHECKIN_ROWS[scale];
          const value = form.answers[scale];
          return (
            <div key={scale}>
              <div className="flex min-h-7 items-center justify-between gap-2">
                <span className="text-[14px] font-medium text-foreground">{row.label}</span>
                {value !== null && (
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, answers: { ...f.answers, [scale]: null } }))}
                    className="min-h-7 rounded-md px-2 text-[12.5px] text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    aria-label={`Clear ${row.label}`}
                  >
                    Clear
                  </button>
                )}
              </div>
              <SegmentedControl
                block
                size="lg"
                radius="rounded"
                label={`${row.label}, 1 to 5`}
                options={OPTIONS}
                value={value === null ? "" : String(value)}
                onValueChange={(v) => setForm((f) => ({ ...f, answers: { ...f.answers, [scale]: Number(v) } }))}
                className="mt-1"
              />
              <div className="mt-1 flex justify-between text-[12px] text-muted-foreground">
                <span>1 = {row.low}</span>
                <span>5 = {row.high}</span>
              </div>
            </div>
          );
        })}
        <Textarea
          label="Note (optional)"
          minRows={2}
          maxLength={1000}
          value={form.notes}
          onValueChange={(notes) => setForm((f) => ({ ...f, notes }))}
        />
      </div>
    </Sheet>
  );
}
