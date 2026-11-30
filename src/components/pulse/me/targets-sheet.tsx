"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setTargetsAction } from "@/app/(app)/me/actions";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { Input } from "@/components/input";
import { SegmentedControl } from "@/components/segmented-control";
import { Sheet } from "@/components/sheet";
import { TimePicker } from "@/components/time-picker";
import { toast } from "@/components/toast-stack";
import {
  draftFromTargets,
  parseTargetsDraft,
  targetLabel,
  type TargetKey,
  type TargetValues,
  type TargetsDraft,
} from "./me-logic";

const BTN = "min-h-11";
const HEADING = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

function Num({ k, draft, set, unit, error }: { k: TargetKey; draft: TargetsDraft; set: (k: TargetKey, v: string) => void; unit: string; error: TargetKey | null }) {
  return (
    <Input
      label={targetLabel(k)}
      inputMode="decimal"
      value={draft[k]}
      onValueChange={(v) => set(k, v)}
      trailing={<span className="text-[12px] text-muted-foreground">{unit}</span>}
      error={error === k ? " " : undefined}
      placeholder="Not set"
    />
  );
}

function TargetsForm({ targets, version, today, onClose }: { targets: TargetValues; version: number; today: string; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<TargetsDraft>(() => draftFromTargets(targets));
  const [from, setFrom] = useState<"today" | "date">("today");
  const [date, setDate] = useState<string | null>(today);
  const [error, setError] = useState<{ field: TargetKey | null; message: string } | null>(null);
  const set = (k: TargetKey, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const bad = error?.field ?? null;

  const save = () => {
    const parsed = parseTargetsDraft(draft);
    if (!parsed.ok) return setError({ field: parsed.field, message: parsed.error });
    const effectiveFrom = from === "today" ? today : date;
    if (!effectiveFrom || effectiveFrom > today) return setError({ field: null, message: "Choose today or an earlier date." });
    setError(null);
    startTransition(async () => {
      try {
        const res = await setTargetsAction({ effectiveFrom, baseVersion: version, targets: parsed.targets });
        if (res.ok) {
          toast("Targets updated", { type: "success" });
          onClose();
        } else if (res.code === "conflict") {
          toast("Changed elsewhere, refreshed");
          router.refresh();
          onClose();
        } else setError({ field: null, message: res.error });
      } catch {
        setError({ field: null, message: "Couldn't reach the server. Try again." });
      }
    });
  };

  return (
    <div className="space-y-6 pb-2">
      <section className="space-y-3">
        <h3 className={HEADING}>Nutrition</h3>
        <Num k="kcalTarget" draft={draft} set={set} unit="kcal" error={bad} />
        <div className="grid grid-cols-2 gap-3">
          <Num k="proteinMinG" draft={draft} set={set} unit="g" error={bad} />
          <Num k="proteinMaxG" draft={draft} set={set} unit="g" error={bad} />
          <Num k="fatMinG" draft={draft} set={set} unit="g" error={bad} />
          <Num k="fatMaxG" draft={draft} set={set} unit="g" error={bad} />
          <Num k="fibreTargetG" draft={draft} set={set} unit="g" error={bad} />
          <Num k="waterTargetMl" draft={draft} set={set} unit="ml" error={bad} />
        </div>
      </section>

      <section className="space-y-3">
        <h3 className={HEADING}>Activity</h3>
        <Num k="stepsTarget" draft={draft} set={set} unit="steps" error={bad} />
      </section>

      <section className="space-y-3">
        <h3 className={HEADING}>Sleep</h3>
        <div className="grid grid-cols-2 gap-3">
          <Num k="sleepTargetMinMin" draft={draft} set={set} unit="h" error={bad} />
          <Num k="sleepTargetMaxMin" draft={draft} set={set} unit="h" error={bad} />
          <TimePicker label="Wake time" value={draft.wakeMinute || null} onValueChange={(v) => set("wakeMinute", v ?? "")} minuteStep={5} />
          <TimePicker label="Bedtime" value={draft.bedMinute || null} onValueChange={(v) => set("bedMinute", v ?? "")} minuteStep={5} />
        </div>
      </section>

      <section className="space-y-3 border-t border-border pt-4">
        <h3 className={HEADING}>Apply</h3>
        <SegmentedControl
          label="Apply targets from"
          block
          options={[
            { value: "today", label: "From today" },
            { value: "date", label: "From a date" },
          ]}
          value={from}
          onValueChange={(v) => setFrom(v as "today" | "date")}
        />
        {from === "date" && <DatePicker label="Apply from" value={date} onValueChange={setDate} max={today} weekStartsOn={1} />}
        <p className="text-[12.5px] text-muted-foreground">Days before this date keep the targets they had.</p>
      </section>

      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error.message}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" className={BTN} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" className={BTN} loading={pending} onClick={save}>
          Save targets
        </Button>
      </div>
    </div>
  );
}

export function TargetsSheet({
  open,
  onOpenChange,
  targets,
  version,
  today,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targets: TargetValues;
  version: number;
  today: string;
}) {
  // A fresh form from the latest saved values each time the sheet opens.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((s) => s + 1);
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Targets" description="Leave a box empty to leave that target unset.">
      <TargetsForm key={session} targets={targets} version={version} today={today} onClose={() => onOpenChange(false)} />
    </Sheet>
  );
}
