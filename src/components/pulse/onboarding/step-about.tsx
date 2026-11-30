"use client";

import * as React from "react";
import { useFormContext } from "react-hook-form";
import { Button } from "@/components/button";
import { Checkbox } from "@/components/checkbox";
import { DatePicker } from "@/components/date-picker";
import { Input } from "@/components/input";
import { RadioGroup } from "@/components/radio-group";
import { Textarea } from "@/components/textarea";
import { todayIn } from "@/lib/time";
import { SectionTitle, TextField, useFieldError, useSetValue } from "./fields";
import { MAX_GOALS, SUGGESTED_GOALS, DIET_OPTIONS, ageFromBirthDate, type FormValues } from "./form-model";

function GoalsField() {
  const { watch } = useFormContext<FormValues>();
  const set = useSetValue();
  const error = useFieldError("goals");
  const goals = watch("goals");
  const [draft, setDraft] = React.useState("");
  const [note, setNote] = React.useState<string | null>(null);
  const suggested: readonly string[] = SUGGESTED_GOALS;
  const options = [...SUGGESTED_GOALS, ...goals.filter((g) => !suggested.includes(g))];

  const toggle = (goal: string, on: boolean) => {
    setNote(null);
    set("goals", on ? [...goals, goal] : goals.filter((g) => g !== goal));
  };
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    if (goals.some((g) => g.toLowerCase() === text.toLowerCase())) return setNote("That goal is already in your list.");
    if (goals.length >= MAX_GOALS) return setNote(`You can keep up to ${MAX_GOALS} goals.`);
    set("goals", [...goals, text]);
    setDraft("");
    setNote(null);
  };

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 px-3 text-[13px] font-medium text-foreground">Goals</legend>
      <p className="mb-2 px-3 text-[12.5px] text-muted-foreground">Pick any that fit, or add your own.</p>
      <div className="space-y-0.5">
        {options.map((goal) => (
          <div key={goal} className="flex min-h-11 items-center px-3">
            <Checkbox label={goal} checked={goals.includes(goal)} onCheckedChange={(on) => toggle(goal, on)} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <Input
          label="Add a goal"
          value={draft}
          maxLength={100}
          onValueChange={setDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          hint={note ?? undefined}
          error={error}
          className="flex-1"
        />
        <Button type="button" variant="outline" className="min-h-11" onClick={add}>
          Add
        </Button>
      </div>
    </fieldset>
  );
}

export function AboutStep() {
  const { watch } = useFormContext<FormValues>();
  const set = useSetValue();
  const timezone = watch("timezone");
  const birthDate = watch("birthDate");
  const diet = watch("dietPattern");
  const birthError = useFieldError("birthDate");
  const dietNotesError = useFieldError("dietNotes");
  const considerationsError = useFieldError("exerciseConsiderations");
  const today = todayIn(timezone);
  const age = birthDate ? ageFromBirthDate(birthDate, today) : null;

  return (
    <div className="space-y-8">
      <section aria-labelledby="ob-basics" className="space-y-4">
        <SectionTitle>
          <span id="ob-basics">Basics</span>
        </SectionTitle>
        <TextField name="displayName" label="Your name" required autoComplete="given-name" maxLength={80} hint="What PULSE should call you." />
        <DatePicker
          label="Birth date"
          value={birthDate || null}
          min="1900-01-01"
          max={today}
          onValueChange={(v) => set("birthDate", v ?? "")}
          error={birthError}
          hint={age !== null ? `Age ${age}` : "Used only to work out your age."}
        />
        <TextField name="heightCm" label="Height" numeric unit="cm" />
      </section>

      <section className="space-y-4">
        <GoalsField />
      </section>

      <section aria-labelledby="ob-life" className="space-y-4">
        <SectionTitle>
          <span id="ob-life">Lifestyle</span>
        </SectionTitle>
        <div className="grid grid-cols-2 gap-3">
          <TextField name="deskHoursMin" label="Desk hours, from" numeric unit="h" />
          <TextField name="deskHoursMax" label="Desk hours, to" numeric unit="h" />
        </div>
        <TextField name="stepsTypical" label="Typical daily steps" numeric integer />
        <TextField name="preferredWorkoutTime" label="Preferred workout time" placeholder="e.g. early morning" maxLength={40} />
        <TextField name="maxTrainingMin" label="Most time you can train in a day" numeric integer unit="min" />
      </section>

      <section className="space-y-4">
        <RadioGroup
          label="Diet pattern"
          showLabel
          options={DIET_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          value={diet}
          onValueChange={(v) => set("dietPattern", v)}
        />
        <Textarea
          label="Diet notes"
          minRows={2}
          maxLength={1000}
          placeholder="Allergies, dislikes, anything useful"
          value={watch("dietNotes")}
          onValueChange={(v) => set("dietNotes", v)}
          error={dietNotesError}
        />
        <Textarea
          label="Exercise considerations"
          minRows={2}
          maxLength={1000}
          placeholder="Past injuries, areas to go easy on"
          value={watch("exerciseConsiderations")}
          onValueChange={(v) => set("exerciseConsiderations", v)}
          error={considerationsError}
        />
      </section>

      <p className="px-3 text-[12.5px] leading-relaxed text-muted-foreground">PULSE is a personal wellness tool, not medical advice.</p>
    </div>
  );
}
