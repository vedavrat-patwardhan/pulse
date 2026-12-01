"use client";

import { useState, type FormEvent } from "react";
import { draftCoachProgrammeAction, saveCoachProfileAction, saveCoachProgrammeAction } from "@/app/(app)/train/coach-actions";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { toast } from "@/components/toast-stack";
import { addDays } from "@/lib/local-date";
import { formatMinute } from "@/lib/time";
import { coachProfileSchema, type CoachProfile, type CoachProgramme } from "@/modules/training/domain/flow";
import { shortDate } from "./format";
import { CoachPanel, Field, FlowSteps, fieldClass } from "./coach-ui";
import { useTrainAction } from "./use-train-action";

const baseline = [
  { key: "heightCm", label: "Height (cm)", min: 50, max: 260, step: "any" },
  { key: "weightKg", label: "Weight (kg)", min: 20, max: 500, step: "any" },
  { key: "pushups", label: "Comfortable push-ups", min: 0, max: 200 },
  { key: "pullups", label: "Comfortable pull-ups", min: 0, max: 100 },
  { key: "easyCardioMin", label: "Easy cardio (min)", min: 0, max: 240 },
] as const;

function readProfile(form: HTMLFormElement): CoachProfile | null {
  const data = new FormData(form);
  const numbers = Object.fromEntries(baseline.map(({ key }) => {
    const value = data.get(key);
    return [key, value ? Number(value) : null];
  }));
  const profile = coachProfileSchema.safeParse({ ...Object.fromEntries(data), ...numbers });
  if (profile.success) return profile.data;
  toast(profile.error.issues[0]?.message ?? "Check your training profile.", { type: "error" });
  return null;
}

export function CoachProfilePanel({ initial, today, activePlanId }: {
  initial: Partial<CoachProfile>; today: string; activePlanId: string | null;
}) {
  const { run, pending, router } = useTrainAction();
  const [startDate, setStartDate] = useState<string | null>(today);
  const [draft, setDraft] = useState<{ programme: CoachProgramme; date: string; activePlanId: string | null; profile: CoachProfile } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const profile = readProfile(event.currentTarget);
    if (!profile) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter instanceof HTMLButtonElement && submitter.value === "save") {
      if (await run(() => saveCoachProfileAction(profile))) toast("Training profile saved");
      return;
    }
    if (!startDate) return toast("Choose a start date.", { type: "error" });
    const programme = await run(() => draftCoachProgrammeAction({ profile, startDate }));
    if (programme) setDraft({ programme, date: startDate, activePlanId, profile });
  }

  async function apply() {
    if (!draft) return;
    const plan = await run(() => saveCoachProgrammeAction({ startDate: draft.date, programme: draft.programme, activePlanId: draft.activePlanId, profile: draft.profile }));
    if (plan) {
      toast("Training week scheduled");
      router.push("/train/programme");
    }
  }

  return (
    <CoachPanel id="profile" title="Your training profile" description="Tell Tempo what you want to improve and what fits your day. Use comfortable estimates and leave unknown numbers blank.">
      <form onSubmit={(event) => void submit(event)} onChange={() => setDraft(null)} className="space-y-4">
        <Field label="Training goals">
          <textarea className={fieldClass} name="goal" rows={2} required maxLength={500} defaultValue={initial.goal} placeholder="Build consistency and ease back into running." />
        </Field>
        <Field label="Training days, time and preferred routine">
          <textarea className={fieldClass} name="availability" rows={2} required maxLength={500} defaultValue={initial.availability} placeholder="Weekdays at 5 AM. Pranayam and yoga, then up to an hour at the gym or an easy run." />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Equipment"><input className={fieldClass} name="equipment" maxLength={300} defaultValue={initial.equipment} placeholder="Gym, dumbbells, yoga mat" /></Field>
          <Field label="Movement limits or recent changes"><input className={fieldClass} name="considerations" maxLength={500} defaultValue={initial.considerations} placeholder="Returning after a break" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {baseline.map((field) => (
            <Field key={field.key} label={field.label}>
              <input className={fieldClass} name={field.key} type="number" min={field.min} max={field.max} step={"step" in field ? field.step : 1} defaultValue={initial[field.key] ?? ""} />
            </Field>
          ))}
        </div>
        <DatePicker label="Start date" min={today} value={startDate} onValueChange={(date) => { setStartDate(date); setDraft(null); }} className="max-w-xs" />
        <p className="text-xs text-muted-foreground">Drafting shares these answers and relevant workout, assessment and pain logs with Anthropic.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" value="draft" loading={pending}>Draft my week</Button>
          <Button type="submit" value="save" variant="outline" disabled={pending}>Save profile</Button>
        </div>
      </form>
      {draft && (
        <div className="space-y-4 border-t border-border pt-4">
          <header>
            <h3 className="font-display text-xl">{draft.programme.name}</h3>
            <p className="text-sm text-muted-foreground">{draft.programme.rationale}</p>
          </header>
          {draft.programme.days.toSorted((a, b) => a.dayOffset - b.dayOffset).map(({ dayOffset, startMinute, flow }) => (
            <details key={dayOffset} className="rounded-lg border border-border px-3 py-2">
              <summary className="cursor-pointer py-1 font-medium">{shortDate(addDays(draft.date, dayOffset))} · {flow.name}{startMinute == null ? "" : ` · ${formatMinute(startMinute)}`}</summary>
              <FlowSteps flow={flow} />
            </details>
          ))}
          <Button onClick={() => void apply()} loading={pending}>{draft.activePlanId ? "Replace active programme" : "Schedule this week"}</Button>
        </div>
      )}
    </CoachPanel>
  );
}
