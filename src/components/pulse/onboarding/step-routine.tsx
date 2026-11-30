"use client";

import { useFormContext } from "react-hook-form";
import { StepperInput } from "@/components/stepper-input";
import { TimePicker } from "@/components/time-picker";
import { TimezonePicker } from "@/components/timezone-picker";
import { Button } from "@/components/button";
import { SectionTitle, useFieldError, useSetValue } from "./fields";
import { bedMinuteFrom, formatDuration, hhmmToMinutes, timeInBedMinutes, type FormValues } from "./form-model";

const FORMAT = { minimumFractionDigits: 0, maximumFractionDigits: 2 } as const;

function SleepStepper({ name, label, error }: { name: "sleepMin" | "sleepMax"; label: string; error?: string }) {
  const { watch } = useFormContext<FormValues>();
  const set = useSetValue();
  const value = Number(watch(name));
  return (
    <div className="min-w-0">
      <p className="px-3 pb-1.5 text-[13px] font-medium text-foreground">{label}</p>
      <StepperInput label={label} variant="field" value={Number.isFinite(value) ? value : 0} min={3} max={14} step={0.25} unit="h" format={FORMAT} onValueChange={(v) => set(name, String(v))} />
      {error && <p className="pl-3 pt-1.5 text-[12.5px] text-red-600">{error}</p>}
    </div>
  );
}

export function RoutineStep() {
  const { watch } = useFormContext<FormValues>();
  const set = useSetValue();
  const timezone = watch("timezone");
  const [wake, bed, sleepMin, sleepMax] = [watch("wake"), watch("bed"), watch("sleepMin"), watch("sleepMax")];
  const wakeError = useFieldError("wake");
  const bedError = useFieldError("bed");
  const minError = useFieldError("sleepMin");
  const maxError = useFieldError("sleepMax");

  const wakeMin = hhmmToMinutes(wake);
  const bedClock = hhmmToMinutes(bed);
  const inBed = bedClock === null ? null : timeInBedMinutes(wakeMin, bedMinuteFrom(wakeMin, bedClock));
  const hasTarget = sleepMin !== "" || sleepMax !== "";

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <SectionTitle>Timezone</SectionTitle>
        <TimezonePicker label="Timezone" value={timezone} onChange={(iana) => set("timezone", iana)} />
      </section>

      <section className="space-y-4">
        <SectionTitle>Wake and bed</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <TimePicker label="Wake time" value={wake || null} onValueChange={(t) => set("wake", t ?? "")} error={wakeError} />
          <TimePicker label="Bedtime" value={bed || null} onValueChange={(t) => set("bed", t ?? "")} error={bedError} />
        </div>
        {inBed !== null && (
          <p className="px-3 text-[13px] text-muted-foreground" aria-live="polite">
            ≈ {formatDuration(inBed)} in bed
          </p>
        )}
      </section>

      <section className="space-y-4">
        <SectionTitle>Sleep target</SectionTitle>
        {hasTarget ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <SleepStepper name="sleepMin" label="At least" error={minError} />
              <SleepStepper name="sleepMax" label="Up to" error={maxError} />
            </div>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => {
                set("sleepMin", "");
                set("sleepMax", "");
              }}
            >
              Clear sleep target
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              set("sleepMin", "7");
              set("sleepMax", "8");
            }}
          >
            Set a sleep target
          </Button>
        )}
        <p className="px-3 text-[12.5px] leading-relaxed text-muted-foreground">A range you can adjust as you learn what rests you best.</p>
      </section>
    </div>
  );
}
