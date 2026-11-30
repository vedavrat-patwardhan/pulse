"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { uuidv7 } from "uuidv7";
import { logPainAction, updatePainAction } from "@/app/(app)/me/recovery/actions";
import { mutate } from "@/offline/mutate";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { SegmentedControl } from "@/components/segmented-control";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { Switch } from "@/components/switch";
import { Textarea } from "@/components/textarea";
import { toast } from "@/components/toast-stack";
import type { PainRecord } from "@/modules/recovery";
import { PAIN_TRIGGERS, PAIN_TYPES } from "@/modules/recovery/schemas";
import { PAIN_AREA_LABEL, type PainArea, type PainSide } from "@/modules/recovery/domain/pain";
import { BodyMap } from "./body-map";
import { effectiveSide, intensityWord, isMidline } from "./body-map-model";
import { DISCLAIMER, TRIGGER_OPTIONS, TYPE_OPTIONS, toLocalInput } from "./pain-labels";

type PainType = (typeof PAIN_TYPES)[number];
type PainTrigger = (typeof PAIN_TRIGGERS)[number];

type Form = {
  area: PainArea | null;
  side: PainSide | null;
  intensity: number | null;
  type: PainType | null;
  trigger: PainTrigger | "";
  affects: boolean;
  duration: string;
  notes: string;
  whenMode: "now" | "earlier";
  when: string;
};

const INTENSITY_OPTIONS = Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: String(i) }));
const SIDE_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
  { value: "both", label: "Both" },
];
const WHEN_OPTIONS = [
  { value: "now", label: "Now" },
  { value: "earlier", label: "Earlier" },
];

function initialForm(initial: PainRecord | undefined, defaultBodyArea?: PainArea, defaultTrigger?: string): Form {
  if (initial) {
    return {
      area: initial.bodyArea as PainArea,
      side: initial.side === "na" ? null : initial.side,
      intensity: initial.intensity,
      type: initial.type as PainType,
      trigger: (initial.trigger ?? "") as PainTrigger | "",
      affects: initial.affectsMovement,
      duration: initial.durationMin === null ? "" : String(initial.durationMin),
      notes: initial.notes ?? "",
      whenMode: "earlier",
      when: toLocalInput(new Date(initial.occurredAt)),
    };
  }
  return {
    area: defaultBodyArea ?? null,
    side: null,
    intensity: null,
    type: null,
    trigger: (defaultTrigger ?? "") as PainTrigger | "",
    affects: false,
    duration: "",
    notes: "",
    whenMode: "now",
    when: "",
  };
}

export type PainLogSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Present when editing an existing entry. */
  initial?: PainRecord;
  defaultBodyArea?: PainArea;
  /** Links a new entry to a training session. */
  trainingSessionId?: string;
  /** One of "run" | "gym" | "yoga" | "sitting" | "walking" | "other". */
  defaultTrigger?: string;
  onSaved?: (record: PainRecord) => void;
};

export function PainLogSheet({
  open,
  onOpenChange,
  initial,
  defaultBodyArea,
  trainingSessionId,
  defaultTrigger,
  onSaved,
}: PainLogSheetProps) {
  const router = useRouter();
  const [form, setForm] = React.useState<Form>(() => initialForm(initial, defaultBodyArea, defaultTrigger));
  const [wasOpen, setWasOpen] = React.useState(open);
  const [saving, setSaving] = React.useState(false);
  // One client id per new entry, kept until it saves so a retry can't create a duplicate.
  const idRef = React.useRef<string | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setForm(initialForm(initial, defaultBodyArea, defaultTrigger));
    }
  }
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  const side = effectiveSide(form.area, form.side);
  const durationText = form.duration.trim();
  const durationNum = durationText === "" ? null : Number(durationText);
  const durationError =
    durationNum !== null && (!Number.isInteger(durationNum) || durationNum < 0 || durationNum > 1440)
      ? "Whole minutes, 0 to 1440."
      : undefined;
  const whenError = form.whenMode === "earlier" && !form.when ? "Pick when it happened." : undefined;
  const canSave =
    form.area !== null && side !== null && form.intensity !== null && form.type !== null && !durationError && !whenError;
  const easeHint = (form.intensity !== null && form.intensity >= 7) || form.affects;

  const save = async () => {
    if (!canSave || form.area === null || side === null || form.intensity === null || form.type === null) return;
    setSaving(true);
    try {
      const fields = {
        bodyArea: form.area,
        side,
        intensity: form.intensity,
        type: form.type,
        trigger: form.trigger || null,
        trainingSessionId: initial ? initial.trainingSessionId : (trainingSessionId ?? null),
        durationMin: durationNum,
        affectsMovement: form.affects,
        notes: form.notes.trim() || null,
      };
      const occurredAt = form.whenMode === "earlier" ? new Date(form.when) : undefined;
      // The time is fixed now, so a log queued offline keeps when it happened, not when it syncs.
      const newEntry = { id: initial ? initial.id : (idRef.current ??= uuidv7()), occurredAt: occurredAt ?? new Date(), ...fields };
      const res = initial
        ? await updatePainAction({ id: initial.id, baseVersion: initial.version, occurredAt: occurredAt ?? new Date(), ...fields })
        : await mutate({ name: "pain.log", payload: newEntry, fallback: undefined }, () => logPainAction(newEntry));
      if (res.ok) {
        idRef.current = null;
        if (!("queued" in res && res.queued)) toast(initial ? "Pain entry updated" : "Pain logged", { type: "success" });
        onOpenChange(false);
        if (res.data) onSaved?.(res.data);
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
      title={initial ? "Edit pain entry" : "Log pain"}
      description="Tap where it hurts, then say how strong it is."
      footer={({ close }) => (
        <div className="w-full space-y-2">
          <p className="text-[12px] text-muted-foreground">{DISCLAIMER}</p>
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="ml-auto" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={!canSave} loading={saving}>
              {initial ? "Save changes" : "Log pain"}
            </Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-6">
        <BodyMap value={form.area} onChange={(area) => set({ area })} disabled={saving} />

        {form.area && (
          <div className="space-y-1.5">
            <span className="text-[13px] font-medium text-foreground">Side</span>
            {isMidline(form.area) ? (
              <p className="text-[13px] text-muted-foreground">{PAIN_AREA_LABEL[form.area]} has no left or right.</p>
            ) : (
              <SegmentedControl
                block
                size="lg"
                radius="rounded"
                label="Side"
                options={SIDE_OPTIONS}
                value={form.side ?? ""}
                onValueChange={(v) => set({ side: v as PainSide })}
              />
            )}
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-medium text-foreground">Intensity</span>
            <span className="font-display text-[13px] text-muted-foreground tabular-nums" aria-live="polite">
              {form.intensity === null ? "0 none to 10 worst" : `${form.intensity}/10 · ${intensityWord(form.intensity)}`}
            </span>
          </div>
          <SegmentedControl
            block
            size="md"
            radius="rounded"
            label="Intensity, 0 to 10"
            options={INTENSITY_OPTIONS}
            value={form.intensity === null ? "" : String(form.intensity)}
            onValueChange={(v) => set({ intensity: Number(v) })}
          />
        </div>

        <Select label="Type" placeholder="Choose a type" options={TYPE_OPTIONS} value={form.type} onValueChange={(type) => set({ type: type as PainType })} />
        <Select label="Trigger (optional)" options={TRIGGER_OPTIONS} value={form.trigger} onValueChange={(trigger) => set({ trigger: trigger as PainTrigger | "" })} />

        <Switch
          checked={form.affects}
          onCheckedChange={(affects) => set({ affects })}
          label="It affects how I move"
          description="For example limping, guarding it or stopping an exercise."
        />

        {easeHint && (
          <Alert tone="info" title="Worth easing off">
            Consider easing the load on this area. If it continues, a physiotherapist or doctor can assess it.
          </Alert>
        )}

        <div className="space-y-2">
          <span className="text-[13px] font-medium text-foreground">When</span>
          <SegmentedControl
            label="When it happened"
            options={WHEN_OPTIONS}
            value={form.whenMode}
            onValueChange={(v) =>
              set(v === "earlier" ? { whenMode: "earlier", when: form.when || toLocalInput(new Date()) } : { whenMode: "now" })
            }
          />
          {form.whenMode === "earlier" && (
            <Input
              type="datetime-local"
              label="Date and time"
              value={form.when}
              max={toLocalInput(new Date())}
              error={whenError}
              onValueChange={(when) => set({ when })}
            />
          )}
        </div>

        <Input
          label="Duration in minutes (optional)"
          type="number"
          inputMode="numeric"
          min={0}
          max={1440}
          value={form.duration}
          error={durationError}
          onValueChange={(duration) => set({ duration })}
        />
        <Textarea label="Note (optional)" minRows={2} maxLength={1000} value={form.notes} onValueChange={(notes) => set({ notes })} />
      </div>
    </Sheet>
  );
}
