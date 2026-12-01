"use client";

import { useState } from "react";
import { draftCustomFlowAction, saveWorkoutFlowAction } from "@/app/(app)/train/coach-actions";
import { startSessionAction } from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { uuidv7 } from "uuidv7";
import { flowSchema, type FlowStep, type WorkoutFlow } from "@/modules/training/domain/flow";
import { CoachPanel, Field, KindSelect, fieldClass } from "./coach-ui";
import { ExercisePicker } from "./exercise-picker";
import { sessionHref } from "./routes";
import { useTrainAction } from "./use-train-action";

const newStep = (): FlowStep => ({
  name: "", exerciseId: null, durationSec: 60, reps: null, restSec: 0, sets: 1, notes: "",
});

export function FlowBuilder({ today }: { today: string }) {
  const [flow, setFlow] = useState<WorkoutFlow>({ name: "", kind: "gym", steps: [newStep()] });
  const [request, setRequest] = useState("");
  const [pick, setPick] = useState<number | null>(null);
  const { pending, run, router } = useTrainAction();

  function editStep(index: number, patch: Partial<FlowStep>) {
    setFlow((current) => ({ ...current, steps: current.steps.map((step, i) => index === i ? { ...step, ...patch } : step) }));
  }

  async function generate() {
    const draft = await run(() => draftCustomFlowAction(request));
    if (draft) setFlow(draft);
  }

  async function save(start: boolean) {
    const parsed = flowSchema.safeParse(flow);
    if (!parsed.success) return toast(parsed.error.issues[0]?.message ?? "Check the workout steps.", { type: "error" });
    const template = await run(() => saveWorkoutFlowAction(parsed.data));
    if (!template) return;
    if (!start) {
      toast("Workout saved");
      return;
    }
    const session = await run(() => startSessionAction({
      id: uuidv7(), localDate: today, kind: parsed.data.kind, sessionTemplateId: template.id,
    }));
    if (session) router.push(sessionHref(session.kind, session.id));
  }

  return (
    <CoachPanel id="build" title="Build a workout" description="Describe a session to Tempo, or set the steps yourself.">
      <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void generate(); }}>
        <Field label="Describe your workout">
          <textarea className={fieldClass} rows={2} value={request} onChange={(event) => setRequest(event.target.value)} maxLength={2000} placeholder="15 minutes of pranayam, or 3 minutes of walking, 1 minute of rest, then 2 minutes of jogging." />
        </Field>
        <Button variant="outline" type="submit" loading={pending} disabled={request.trim().length < 4}>Draft with Tempo</Button>
      </form>

      <form className="space-y-4 border-t border-border pt-4" onSubmit={(event) => {
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent).submitter;
        void save(button instanceof HTMLButtonElement && button.value === "start");
      }}>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Workout name"><input className={fieldClass} value={flow.name} maxLength={100} onChange={(event) => setFlow({ ...flow, name: event.target.value })} required /></Field>
          <Field label="Workout type"><KindSelect value={flow.kind} onChange={(kind) => setFlow({ ...flow, kind })} /></Field>
        </div>
        {flow.steps.map((step, index) => (
          <fieldset key={index} className="space-y-2 rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-medium">Step {index + 1}</legend>
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto]">
              <Field label="Activity"><input className={fieldClass} value={step.name} required maxLength={100} onChange={(event) => editStep(index, { name: event.target.value, exerciseId: null })} /></Field>
              <Button variant="outline" className="min-h-11" onClick={() => setPick(index)}>Choose exercise</Button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Target">
                <select className={fieldClass} value={step.reps == null ? "time" : "reps"} onChange={(event) => editStep(index, event.target.value === "reps" ? { reps: 10, durationSec: null } : { reps: null, durationSec: 60 })}>
                  <option value="time">Timed</option><option value="reps">Reps</option>
                </select>
              </Field>
              <Field label={step.reps == null ? "Seconds" : "Reps"}>
                <input className={fieldClass} type="number" min={1} max={step.reps == null ? 10800 : 200} required value={(step.reps ?? step.durationSec) || ""} onChange={(event) => editStep(index, step.reps == null ? { durationSec: Number(event.target.value) } : { reps: Number(event.target.value) })} />
              </Field>
              <Field label="Sets"><input className={fieldClass} type="number" min={1} max={10} required value={step.sets || ""} onChange={(event) => editStep(index, { sets: Number(event.target.value) })} /></Field>
              <Field label="Rest after (sec)"><input className={fieldClass} type="number" min={0} max={900} value={step.restSec} onChange={(event) => editStep(index, { restSec: Number(event.target.value) })} /></Field>
            </div>
            <Field label="Cue or notes"><input className={fieldClass} value={step.notes} maxLength={500} onChange={(event) => editStep(index, { notes: event.target.value })} /></Field>
            {flow.steps.length > 1 && <Button size="sm" variant="ghost" onClick={() => setFlow({ ...flow, steps: flow.steps.filter((_, i) => index !== i) })}>Remove step</Button>}
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={flow.steps.length >= 20} onClick={() => setFlow({ ...flow, steps: [...flow.steps, newStep()] })}>Add step</Button>
          <Button type="submit" value="save" variant="outline" disabled={pending}>Save workout</Button>
          <Button type="submit" value="start" loading={pending}>Save and start</Button>
        </div>
      </form>
      <ExercisePicker title="Choose an exercise" open={pick != null} onOpenChange={(open) => { if (!open) setPick(null); }} onPick={(exercise) => {
        if (pick != null) editStep(pick, { name: exercise.name, exerciseId: exercise.id });
      }} />
    </CoachPanel>
  );
}
