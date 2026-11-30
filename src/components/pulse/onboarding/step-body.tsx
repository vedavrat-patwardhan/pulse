"use client";

import { useFormContext } from "react-hook-form";
import { DatePicker } from "@/components/date-picker";
import { SegmentedControl } from "@/components/segmented-control";
import { todayIn } from "@/lib/time";
import { SectionTitle, TextField, useFieldError, useSetValue } from "./fields";
import { MEASUREMENT_FIELDS, METRIC_FIELDS, convertLength, type FormValues, type LengthUnit } from "./form-model";

export function BodyStep() {
  const { watch, getValues } = useFormContext<FormValues>();
  const set = useSetValue();
  const unit = watch("measurementUnit");
  const measuredAt = watch("measuredAt");
  const dateError = useFieldError("measuredAt");
  const today = todayIn(watch("timezone"));

  const changeUnit = (next: string) => {
    const to = next as LengthUnit;
    const from = getValues("measurementUnit");
    if (to === from) return;
    for (const { key } of MEASUREMENT_FIELDS) {
      set(`measurements.${key}`, convertLength(getValues(`measurements.${key}`), from, to));
    }
    set("measurementUnit", to);
  };

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <SectionTitle>Body metrics</SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          {METRIC_FIELDS.map((m) => (
            <TextField key={m.key} name={`metrics.${m.key}`} label={m.label} numeric unit={m.unit} />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <SectionTitle>Measurements</SectionTitle>
          <SegmentedControl
            label="Measurement unit"
            size="sm"
            value={unit}
            onValueChange={changeUnit}
            options={[
              { value: "cm", label: "cm" },
              { value: "in", label: "in" },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          {MEASUREMENT_FIELDS.map((m) => (
            <TextField key={m.key} name={`measurements.${m.key}`} label={m.label} numeric unit={unit} />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle>When and how</SectionTitle>
        <DatePicker label="Measured on" value={measuredAt || null} max={today} onValueChange={(v) => set("measuredAt", v ?? "")} error={dateError} hint="Leave blank for today." />
        <TextField name="source" label="Source" placeholder="e.g. smart scale, tape" maxLength={60} />
      </section>

      <p className="px-3 text-[12.5px] leading-relaxed text-muted-foreground">
        These are your own measurements, not clinical values. Body-composition readings from consumer devices are estimates.
      </p>
    </div>
  );
}
