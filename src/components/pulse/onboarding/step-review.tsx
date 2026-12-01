"use client";

import { useFormContext } from "react-hook-form";
import { Button } from "@/components/button";
import { todayIn } from "@/lib/time";
import {
  DIET_OPTIONS,
  MEASUREMENT_FIELDS,
  METRIC_FIELDS,
  REMINDER_SWITCHES,
  STEP_META,
  STEP_IDS,
  ageFromBirthDate,
  bedMinuteFrom,
  formatDuration,
  hhmmToMinutes,
  timeInBedMinutes,
  type FormValues,
  type StepId,
} from "./form-model";

type Row = [label: string, value: string];

function Section({ id, rows, onEdit, empty }: { id: StepId; rows: Row[]; onEdit: (step: number) => void; empty?: string }) {
  const shown = rows.filter(([, v]) => v !== "");
  return (
    <section className="rounded-[14px] border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[14px] font-semibold text-foreground">{STEP_META[id].label}</h3>
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => onEdit(STEP_IDS.indexOf(id))} aria-label={`Edit ${STEP_META[id].label}`}>
          Edit
        </Button>
      </div>
      {shown.length === 0 ? (
        <p className="mt-1 text-[13px] text-muted-foreground">{empty ?? "Nothing added."}</p>
      ) : (
        <dl className="mt-1 space-y-1.5">
          {shown.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 text-[13px]">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className="text-right text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

const range = (a: string, b: string, unit: string) => (a && b ? `${a}–${b} ${unit}` : a || b ? `${a || b} ${unit}` : "");
const withUnit = (v: string, unit: string) => (v ? `${v} ${unit}` : "");

export function ReviewStep({ onEdit }: { onEdit: (step: number) => void }) {
  const { getValues } = useFormContext<FormValues>();
  const v = getValues();
  const age = v.birthDate ? ageFromBirthDate(v.birthDate, todayIn(v.timezone)) : null;
  const diet = DIET_OPTIONS.find((o) => o.value === v.dietPattern)?.label ?? "";
  const wake = hhmmToMinutes(v.wake);
  const bedClock = hhmmToMinutes(v.bed);
  const inBed = bedClock === null ? null : timeInBedMinutes(wake, bedMinuteFrom(wake, bedClock));
  const n = v.nutrition;
  const on: string[] = REMINDER_SWITCHES.filter((s) => v.reminders[s.key]).map((s) => s.label);
  if (v.reminders.quietEnabled) on.push("Quiet hours");

  return (
    <div className="space-y-3">
      <Section
        id="about"
        onEdit={onEdit}
        rows={[
          ["Name", v.displayName],
          ["Age", age === null ? "" : String(age)],
          ["Height", withUnit(v.heightCm, "cm")],
          ["Goals", v.goals.join(", ")],
          ["Diet", diet],
          ["Desk hours", range(v.deskHoursMin, v.deskHoursMax, "h")],
          ["Typical steps", v.stepsTypical],
          ["Workout time", v.preferredWorkoutTime],
          ["Max training", withUnit(v.maxTrainingMin, "min")],
        ]}
      />
      <Section
        id="body"
        onEdit={onEdit}
        empty="Skipped. You can add this later."
        rows={[
          ...METRIC_FIELDS.map((m): Row => [m.label, withUnit(v.metrics[m.key], m.unit)]),
          ...MEASUREMENT_FIELDS.map((m): Row => [m.label, withUnit(v.measurements[m.key], v.measurementUnit)]),
        ]}
      />
      <Section
        id="routine"
        onEdit={onEdit}
        rows={[
          ["Timezone", v.timezone],
          ["Wake", v.wake],
          ["Bedtime", v.bed],
          ["In bed", inBed === null ? "" : `≈ ${formatDuration(inBed)}`],
          ["Sleep target", range(v.sleepMin, v.sleepMax, "h")],
        ]}
      />
      <Section
        id="nutrition"
        onEdit={onEdit}
        rows={[
          ["Calories", withUnit(n.kcalTarget, "kcal")],
          ["Protein", range(n.proteinMinG, n.proteinMaxG, "g")],
          ["Fat", range(n.fatMinG, n.fatMaxG, "g")],
          ["Fibre", withUnit(n.fibreTargetG, "g")],
          ["Water", withUnit(n.waterTargetMl, "ml")],
        ]}
      />
      <Section id="training" onEdit={onEdit} empty="You can add a baseline later in Tempo trainer." rows={[
        ["Training availability", v.trainingAvailability],
        ["Equipment", v.trainingEquipment],
        ["Comfortable push-ups", v.pushups],
        ["Comfortable pull-ups", v.pullups],
        ["Easy cardio", withUnit(v.easyCardioMin, "min")],
      ]} />
      <Section id="reminders" onEdit={onEdit} rows={[["On", on.join(", ")]]} empty="All reminders off." />
      <p className="px-1 pt-2 text-[12.5px] leading-relaxed text-muted-foreground">PULSE is a personal wellness tool, not medical advice.</p>
    </div>
  );
}
