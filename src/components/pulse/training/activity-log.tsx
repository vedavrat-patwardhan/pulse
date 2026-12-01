"use client";

import { useRef, useState, type FormEvent } from "react";
import { uuidv7 } from "uuidv7";
import { logCompletedWorkoutAction } from "@/app/(app)/train/coach-actions";
import { logWaterAction } from "@/app/(app)/nutrition/actions";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { isLocalDate } from "@/lib/local-date";
import { plannedToInstant } from "@/lib/time";
import type { WorkoutFlow, WorkoutLogInput } from "@/modules/training/domain/flow";
import type { ExerciseView } from "@/modules/training/application/exercises";
import { CoachPanel, Field, KindSelect, fieldClass } from "./coach-ui";
import { ExercisePicker } from "./exercise-picker";
import { useTrainAction } from "./use-train-action";

type SetInput = NonNullable<WorkoutLogInput["exercises"]>[number];
type Entry = { exercise: ExerciseView; values: SetInput };

function minuteOf(field: FormDataEntryValue | null) {
  const [hour, minute] = String(field).split(":").map(Number);
  return hour * 60 + minute;
}

export function ActivityLog({ today, date, clock, tz }: { today: string; date: string; clock: string; tz: string }) {
  const [mode, setMode] = useState<"workout" | "water">("workout");
  const [kind, setKind] = useState<WorkoutFlow["kind"]>("gym");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [picker, setPicker] = useState(false);
  const id = useRef<string | null>(null);
  const { run, pending } = useTrainAction();

  function updateEntry(index: number, patch: Partial<SetInput>) {
    setEntries((current) => current.map((entry, i) => i === index ? { ...entry, values: { ...entry.values, ...patch } } : entry));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const date = data.get("date");
    const minute = minuteOf(data.get("time"));
    if (!isLocalDate(date) || !Number.isInteger(minute)) return toast("Choose a date and time.", { type: "error" });
    const at = plannedToInstant(date, minute, tz);
    if (at.getTime() > Date.now()) return toast("Enter a time that has already passed.", { type: "error" });
    id.current ??= uuidv7();
    const key = id.current;
    const number = (field: string) => data.get(field) ? Number(data.get(field)) : null;
    const result = mode === "water"
      ? await run(() => logWaterAction({ id: key, amountMl: Number(data.get("ml")), at }))
      : await run(() => logCompletedWorkoutAction({
          id: key, kind, date, startMinute: minute, durationMin: Number(data.get("duration")),
          name: String(data.get("name")), notes: String(data.get("notes") ?? ""), rpe: number("rpe"),
          distanceM: number("km") == null ? null : Number(data.get("km")) * 1000,
          exercises: entries.map((entry) => entry.values),
        }));
    if (!result) return;
    toast(mode === "water" ? "Water logged" : "Workout logged");
    id.current = null;
    form.reset();
    setEntries([]);
  }

  return (
    <CoachPanel id="log" title="Log what you did" description="Record a completed workout or a drink at its actual time.">
      <div className="flex gap-2" aria-label="Log type">
        <Button variant={mode === "workout" ? "primary" : "outline"} aria-pressed={mode === "workout"} disabled={pending} onClick={() => { id.current = null; setMode("workout"); }}>Workout</Button>
        <Button variant={mode === "water" ? "primary" : "outline"} aria-pressed={mode === "water"} disabled={pending} onClick={() => { id.current = null; setMode("water"); }}>Water</Button>
      </div>
      <form key={mode} onSubmit={(event) => void submit(event)} className="space-y-3">
        {mode === "workout" && <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Workout name"><input className={fieldClass} name="name" placeholder="Light return to the gym" maxLength={100} required /></Field>
          <Field label="Workout type"><KindSelect value={kind} onChange={setKind} /></Field>
        </div>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date"><input className={fieldClass} name="date" type="date" defaultValue={date} max={today} required /></Field>
          <Field label={mode === "water" ? "Time" : "Start time"}><input className={fieldClass} name="time" type="time" defaultValue={clock} required /></Field>
          {mode === "water"
            ? <Field label="Amount (ml)"><input className={fieldClass} name="ml" type="number" min="1" max="3000" placeholder="250" required /></Field>
            : <Field label="Duration (min)"><input className={fieldClass} name="duration" type="number" min="1" max="600" required /></Field>}
        </div>
        {mode === "workout" && <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Effort (1–10)"><input className={fieldClass} name="rpe" type="number" min="1" max="10" /></Field>
            {kind === "run" && <Field label="Distance (km)"><input className={fieldClass} name="km" type="number" min="0" max="1000" step="any" /></Field>}
          </div>
          <Field label="Notes"><textarea className={fieldClass} name="notes" rows={2} maxLength={500} /></Field>
          {entries.map(({ exercise, values }, index) => (
            <fieldset key={index} className="space-y-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-medium">{exercise.name}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="Sets"><input className={fieldClass} type="number" min={1} max={20} required value={values.sets || ""} onChange={(e) => updateEntry(index, { sets: Number(e.target.value) })} /></Field>
                <Field label="Reps per set"><input className={fieldClass} type="number" min={1} max={1000} value={values.reps ?? ""} onChange={(e) => updateEntry(index, { reps: e.target.value ? Number(e.target.value) : null })} /></Field>
                <Field label="Seconds per set"><input className={fieldClass} type="number" min={1} max={10800} value={values.durationSec ?? ""} onChange={(e) => updateEntry(index, { durationSec: e.target.value ? Number(e.target.value) : null })} /></Field>
                <Field label="Weight (kg)"><input className={fieldClass} type="number" min={0} max={1000} step="any" value={values.weightKg ?? ""} onChange={(e) => updateEntry(index, { weightKg: e.target.value ? Number(e.target.value) : null })} /></Field>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEntries((current) => current.filter((_, i) => i !== index))}>Remove exercise</Button>
            </fieldset>
          ))}
          <Button variant="outline" disabled={entries.length >= 20 || pending} onClick={() => setPicker(true)}>Add exercise</Button>
        </>}
        <div><Button type="submit" loading={pending}>{mode === "water" ? "Log water" : "Log workout"}</Button></div>
      </form>
      <ExercisePicker title="Choose an exercise" open={picker} onOpenChange={setPicker} onPick={(exercise) => {
        setEntries((current) => [...current, { exercise, values: { exerciseId: exercise.id, sets: 1 } }]);
      }} />
    </CoachPanel>
  );
}
