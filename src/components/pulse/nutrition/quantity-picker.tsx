"use client";

import { Select } from "@/components/select";
import { StepperInput } from "@/components/stepper-input";
import { convertQuantity, portionOptions, stepFor, type Portion, type PortionFood } from "./portion";

/** Stepper + portion select (serving sizes, pieces, g/ml). Switching portion keeps the amount roughly the same. */
export function QuantityPicker({
  food,
  quantity,
  portion,
  onChange,
}: {
  food: PortionFood;
  quantity: number;
  portion: Portion;
  onChange: (quantity: number, portion: Portion) => void;
}) {
  const options = portionOptions(food);
  const { step, largeStep, min } = stepFor(portion.unit);
  return (
    <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
      <StepperInput
        label="Quantity"
        value={quantity}
        onValueChange={(q) => onChange(q, portion)}
        min={min}
        max={5000}
        step={step}
        largeStep={largeStep}
        format={{ maximumFractionDigits: 2 }}
      />
      <Select
        label="Portion"
        value={portion.value}
        options={options.map((o) => ({ value: o.value, label: o.label }))}
        onValueChange={(v) => {
          const next = options.find((o) => o.value === v);
          if (next) onChange(convertQuantity(food, quantity, portion, next), next);
        }}
      />
    </div>
  );
}
