"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  addTemplateExerciseAction,
  removeTemplateExerciseAction,
  reorderTemplateExercisesAction,
  updateTemplateExerciseAction,
} from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import { StepperInput } from "@/components/stepper-input";
import { toast } from "@/components/toast-stack";
import type { ActionResult } from "@/lib/action-result";
import type { ExerciseView, TemplateExerciseView, TemplateView } from "@/modules/training";
import { describeRunPrescription, type RunPrescription } from "@/modules/training/domain/run";
import { ExercisePicker } from "./exercise-picker";
import { formatDuration } from "./format";
import { useTrainAction } from "./use-train-action";

type Patch = Partial<Pick<TemplateExerciseView, "targetSets" | "targetRepsMin" | "targetRepsMax" | "targetDurationSec" | "targetRpe" | "restSec">>;

export function TemplateEditor({ initial }: { initial: TemplateView }) {
  const { router } = useTrainAction();
  const [tpl, setTpl] = useState(initial);
  const version = useRef(initial.version);
  const inflight = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timers = useRef<Record<string, number>>({});
  const queued = useRef<Record<string, Patch>>({});
  const [picker, setPicker] = useState(false);
  const [confirmRow, setConfirmRow] = useState<string | null>(null);

  useEffect(() => () => Object.values(timers.current).forEach((t) => window.clearTimeout(t)), []);

  /** Runs saves one after another so each carries the version the last one produced. */
  const enqueue = (call: (baseVersion: number) => Promise<ActionResult<TemplateView>>) => {
    inflight.current++;
    chain.current = chain.current.then(async () => {
      try {
        const res = await call(version.current);
        if (res.ok) {
          version.current = res.data.version;
          if (inflight.current === 1) setTpl(res.data);
        } else if (res.code === "conflict") {
          toast("Changed elsewhere — refreshed");
          router.refresh();
        } else toast(res.error, { type: "error" });
      } catch {
        toast("Couldn't save. Try again.", { type: "error" });
      } finally {
        inflight.current--;
      }
    });
  };

  const edit = (row: TemplateExerciseView, patch: Patch) => {
    setTpl((t) => ({ ...t, exercises: t.exercises.map((e) => (e.rowId === row.rowId ? { ...e, ...patch } : e)) }));
    queued.current[row.rowId] = { ...queued.current[row.rowId], ...patch };
    window.clearTimeout(timers.current[row.rowId]);
    timers.current[row.rowId] = window.setTimeout(() => {
      const send = queued.current[row.rowId];
      delete queued.current[row.rowId];
      if (send) enqueue((baseVersion) => updateTemplateExerciseAction({ templateId: tpl.id, baseVersion, rowId: row.rowId, patch: send }));
    }, 600);
  };

  const move = (index: number, delta: number) => {
    const ids = tpl.exercises.map((e) => e.rowId);
    const to = index + delta;
    if (to < 0 || to >= ids.length) return;
    [ids[index], ids[to]] = [ids[to] as string, ids[index] as string];
    setTpl((t) => ({ ...t, exercises: ids.map((id) => t.exercises.find((e) => e.rowId === id) as TemplateExerciseView) }));
    enqueue((baseVersion) => reorderTemplateExercisesAction({ templateId: tpl.id, baseVersion, orderedIds: ids }));
  };

  const remove = (row: TemplateExerciseView) => {
    if (confirmRow !== row.rowId) return setConfirmRow(row.rowId);
    setConfirmRow(null);
    setTpl((t) => ({ ...t, exercises: t.exercises.filter((e) => e.rowId !== row.rowId) }));
    enqueue((baseVersion) => removeTemplateExerciseAction({ templateId: tpl.id, baseVersion, rowId: row.rowId }));
  };

  const add = (e: ExerciseView) => {
    const timed = e.loadType === "time";
    enqueue((baseVersion) =>
      addTemplateExerciseAction({
        templateId: tpl.id,
        baseVersion,
        exerciseId: e.id,
        targetRepsMin: timed ? null : 8,
        targetRepsMax: timed ? null : 12,
        targetDurationSec: timed ? 30 : null,
        restSec: e.defaultRestSec ?? 90,
      }),
    );
  };

  if (tpl.kind !== "gym") {
    const steps = Array.isArray(tpl.prescription?.steps) ? (tpl.prescription.steps as { slug?: string; exerciseId: string; durationSec: number }[]) : [];
    const run = Array.isArray(tpl.prescription?.blocks) ? describeRunPrescription(tpl.prescription as unknown as RunPrescription) : null;
    return (
      <div className="space-y-3 text-[14px] text-muted-foreground">
        {run && <p>Week 1 prescription: {run}. Later weeks progress automatically, never by more than 10% of run time.</p>}
        {steps.length > 0 && <p>{steps.length} steps, about {formatDuration(steps.reduce((a, s) => a + s.durationSec, 0))}. The routine is fixed in this version.</p>}
        {!run && steps.length === 0 && <p>Nothing to edit for this session.</p>}
      </div>
    );
  }

  return (
    <div>
      <ul className="space-y-3">
        {tpl.exercises.map((row, i) => {
          const timed = row.targetDurationSec != null && row.targetRepsMax == null && row.targetRepsMin == null;
          return (
            <li key={row.rowId} className="rounded-[10px] border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-[16px]"><span className="mr-2 text-[12px] tabular-nums text-muted-foreground">{i + 1}</span>{row.name}</p>
                <div className="flex shrink-0 items-center">
                  <Button variant="ghost" size="icon" aria-label={`Move ${row.name} up`} className="size-11" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp aria-hidden className="size-4" /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Move ${row.name} down`} className="size-11" disabled={i === tpl.exercises.length - 1} onClick={() => move(i, 1)}><ArrowDown aria-hidden className="size-4" /></Button>
                  <Button variant={confirmRow === row.rowId ? "destructive" : "ghost"} size={confirmRow === row.rowId ? "md" : "icon"} aria-label={`Remove ${row.name}`} className={confirmRow === row.rowId ? "min-h-11" : "size-11"} onClick={() => remove(row)} onBlur={() => setConfirmRow(null)}>
                    {confirmRow === row.rowId ? "Remove?" : <Trash2 aria-hidden className="size-4" />}
                  </Button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <StepperInput label="Sets" value={row.targetSets} min={1} max={10} onValueChange={(v) => edit(row, { targetSets: v })} variant="field" />
                {timed ? (
                  <StepperInput label="Seconds" value={row.targetDurationSec ?? 30} min={5} max={600} step={5} onValueChange={(v) => edit(row, { targetDurationSec: v })} variant="field" />
                ) : (
                  <>
                    <StepperInput label="Reps from" value={row.targetRepsMin ?? 8} min={1} max={50} onValueChange={(v) => edit(row, { targetRepsMin: v, ...(row.targetRepsMax != null && row.targetRepsMax < v ? { targetRepsMax: v } : {}) })} variant="field" />
                    <StepperInput label="Reps to" value={row.targetRepsMax ?? row.targetRepsMin ?? 12} min={row.targetRepsMin ?? 1} max={50} onValueChange={(v) => edit(row, { targetRepsMax: v })} variant="field" />
                  </>
                )}
                <StepperInput label="Rest (s)" value={row.restSec} min={0} max={600} step={15} onValueChange={(v) => edit(row, { restSec: v })} variant="field" />
                <StepperInput label="RPE" value={row.targetRpe ?? 7} min={1} max={10} step={0.5} onValueChange={(v) => edit(row, { targetRpe: v })} variant="field" />
              </div>
            </li>
          );
        })}
      </ul>
      {tpl.exercises.length === 0 && <p className="text-[14px] text-muted-foreground">No exercises yet.</p>}
      <Button variant="secondary" className="mt-4 min-h-11" icon={<Plus aria-hidden className="size-4" />} onClick={() => setPicker(true)}>Add exercise</Button>
      <p className="mt-3 text-[12px] text-muted-foreground">Changes apply to future sessions. Sessions you have already started keep their own copy.</p>
      <ExercisePicker open={picker} onOpenChange={setPicker} title="Add exercise" defaultKind="strength" onPick={add} />
    </div>
  );
}
