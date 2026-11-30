"use client";

import { SectionTitle, TextField } from "./fields";

export function NutritionStep() {
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <SectionTitle>Food</SectionTitle>
        <TextField name="nutrition.kcalTarget" label="Calories" numeric integer unit="kcal" />
        <div className="grid grid-cols-2 gap-3">
          <TextField name="nutrition.proteinMinG" label="Protein, from" numeric integer unit="g" />
          <TextField name="nutrition.proteinMaxG" label="Protein, to" numeric integer unit="g" />
          <TextField name="nutrition.fatMinG" label="Fat, from" numeric integer unit="g" />
          <TextField name="nutrition.fatMaxG" label="Fat, to" numeric integer unit="g" />
        </div>
        <TextField name="nutrition.fibreTargetG" label="Fibre" numeric integer unit="g" />
      </section>
      <section className="space-y-4">
        <SectionTitle>Water</SectionTitle>
        <TextField name="nutrition.waterTargetMl" label="Water" numeric integer unit="ml" hint="A gentle guide. Drink to thirst, not to a quota." />
      </section>
      <p className="px-3 text-[12.5px] leading-relaxed text-muted-foreground">
        Starting targets — adjust any time based on how you feel, train and progress.
      </p>
    </div>
  );
}
