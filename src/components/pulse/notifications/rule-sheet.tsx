"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateRuleAction } from "@/app/(app)/me/notifications/actions";
import { Button } from "@/components/button";
import { Sheet } from "@/components/sheet";
import { StepperInput } from "@/components/stepper-input";
import { Switch } from "@/components/switch";
import { TimePicker } from "@/components/time-picker";
import { toast } from "@/components/toast-stack";
import type { RuleDto } from "@/modules/notifications/infrastructure/rules-repository";
import type { Schedule } from "@/modules/notifications/domain/types";
import { hhmmToMinute, KIND_LABEL, minuteToHHMM } from "./rule-meta";

const DAYS: { value: number; label: string }[] = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

function Weekdays({ value, onChange }: { value: number[] | undefined; onChange: (v: number[]) => void }) {
  const selected = value && value.length > 0 ? value : DAYS.map((d) => d.value);
  return (
    <div role="group" aria-label="Days" className="space-y-2">
      <p className="text-[12.5px] text-muted-foreground">Days</p>
      <div className="flex flex-wrap gap-1.5">
        {DAYS.map((d) => {
          const on = selected.includes(d.value);
          return (
            <button
              key={d.value}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const next = on ? selected.filter((x) => x !== d.value) : [...selected, d.value];
                if (next.length > 0) onChange(next);
              }}
              className={`h-10 min-w-12 rounded-md border px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              {d.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RuleForm({ rule, onClose }: { rule: RuleDto; onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [schedule, setSchedule] = useState<Schedule>(rule.schedule);
  const [respectQuiet, setRespectQuiet] = useState(rule.respectQuietHours);
  const [error, setError] = useState<string | null>(null);

  const save = () =>
    startTransition(async () => {
      const res = await updateRuleAction({ id: rule.id, baseVersion: rule.version, schedule, respectQuietHours: respectQuiet });
      if (res.ok) {
        toast.success("Reminder updated");
        router.refresh();
        onClose();
      } else if (res.code === "conflict") {
        toast("Changed elsewhere, refreshed");
        router.refresh();
        onClose();
      } else setError(res.error);
    });

  return (
    <div className="space-y-5 pb-2">
      {schedule.type === "fixed" && (
        <>
          <TimePicker
            label="Time"
            value={minuteToHHMM(schedule.minute)}
            onValueChange={(v) => {
              const m = hhmmToMinute(v);
              if (m !== null) setSchedule({ ...schedule, minute: m });
            }}
          />
          <Weekdays value={schedule.weekdays} onChange={(weekdays) => setSchedule({ ...schedule, weekdays })} />
        </>
      )}
      {schedule.type === "interval" && (
        <>
          <StepperInput
            label="Every (minutes)"
            variant="field"
            value={schedule.everyMin}
            min={15}
            max={720}
            step={15}
            unit="min"
            onValueChange={(everyMin) => setSchedule({ ...schedule, everyMin })}
          />
          <div className="grid grid-cols-2 gap-3">
            <TimePicker
              label="From"
              value={minuteToHHMM(schedule.fromMinute)}
              onValueChange={(v) => {
                const m = hhmmToMinute(v);
                if (m !== null) setSchedule({ ...schedule, fromMinute: m, toMinute: Math.max(schedule.toMinute, m) });
              }}
            />
            <TimePicker
              label="Until"
              value={minuteToHHMM(schedule.toMinute)}
              min={minuteToHHMM(schedule.fromMinute)}
              onValueChange={(v) => {
                const m = hhmmToMinute(v);
                if (m !== null && m >= schedule.fromMinute) setSchedule({ ...schedule, toMinute: m });
              }}
            />
          </div>
          <Weekdays value={schedule.weekdays} onChange={(weekdays) => setSchedule({ ...schedule, weekdays })} />
        </>
      )}
      {schedule.type === "activity" && (
        <StepperInput
          label="Remind me this long before it starts"
          variant="field"
          value={Math.max(0, -schedule.offsetMin)}
          min={0}
          max={120}
          step={5}
          unit="min"
          onValueChange={(lead) => setSchedule({ ...schedule, offsetMin: -lead })}
        />
      )}
      <Switch
        label="Respect quiet hours"
        description="Stay silent during your quiet hours."
        checked={respectQuiet}
        onCheckedChange={setRespectQuiet}
      />
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button onClick={save} loading={pending}>
          Save
        </Button>
        <Button variant="ghost" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export function RuleSheet({ rule, onClose }: { rule: RuleDto | null; onClose: () => void }) {
  return (
    <Sheet open={rule !== null} onOpenChange={(o) => !o && onClose()} title={rule ? KIND_LABEL[rule.kind] : "Reminder"} description="Change when this reminder arrives.">
      {rule && <RuleForm key={`${rule.id}:${rule.version}`} rule={rule} onClose={onClose} />}
    </Sheet>
  );
}
