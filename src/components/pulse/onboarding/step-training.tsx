"use client";

import { TextField } from "./fields";

export function TrainingStep() {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Use a comfortable effort you already know. Leave any field blank if you’re unsure.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField name="pushups" label="Push-ups" unit="reps" numeric integer />
        <TextField name="pullups" label="Pull-ups" unit="reps" numeric integer />
        <TextField name="easyCardioMin" label="Easy cardio" unit="min" numeric integer />
      </div>
      <TextField name="trainingAvailability" label="When and how you like to train" maxLength={500} placeholder="Weekdays at 5 AM · pranayam, yoga, then gym or running" />
      <TextField name="trainingEquipment" label="Equipment you have" maxLength={300} placeholder="Gym, dumbbells, yoga mat" />
      <p className="text-sm text-muted-foreground">You can use this baseline to build your first week with Tempo after setup.</p>
    </div>
  );
}
