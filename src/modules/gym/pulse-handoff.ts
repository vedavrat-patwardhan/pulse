import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { InvalidInputError } from "@/lib/errors";
import type { SessionView } from "@/modules/training/application/sessions";
import { flowResultSchema, flowSegments, readFlow, flowKind } from "@/modules/training/domain/flow";
import type { Handoff } from "./handoff";

export const offerSchema = z.object({
  id: z.uuid(),
  version: z.int().positive(),
  index: z.int().min(0).max(239).default(0),
  extraRestSec: z.int().min(0).max(30).default(0),
  remaining: z.int().min(1).max(10800).optional(),
  totalMs: z.number().min(0).max(86400000).default(0),
  results: z.array(flowResultSchema).max(60).default([]),
  focus: z.uuid().optional(),
  count: z.int().nonnegative().optional(),
  done: z.int().nonnegative().optional(),
});
export type Offer = z.input<typeof offerSchema>;
export function pulseHandoff(s: SessionView, request: Offer): Handoff {
  const req = offerSchema.parse(request);
  const start = Date.parse(s.startedAt);
  if (
    s.status !== "in_progress" ||
    s.pausedAt ||
    req.id !== s.id ||
    req.version !== s.version ||
    Date.now() - start > 20 * 3600000
  )
    throw new InvalidInputError("Refresh the workout and resume it before sending.");
  const flow = readFlow(s.prescription);
  const items: Handoff["items"] = [];
  let done = 0;
  const add = (
    i: number,
    j: number,
    name: string,
    reps: number,
    seconds: number,
    breakSec: number,
    kg: number | null,
    cue: string,
    extra: object = {},
  ) => {
    if (seconds < 0 || seconds > 10800 || reps < 0 || reps > 200 || (!seconds && !reps))
      throw new InvalidInputError("Choose a workout with timed or rep targets.");
    items.push({ i, j, name: name.trim().slice(0, 160), reps, seconds, kg, rest: false, cue, breakSec, ...extra });
  };
  if (flow) {
    const segments = flowSegments(flow, req.extraRestSec);
    const earlier = new Set(
      segments
        .slice(0, req.index)
        .filter((v) => v.type === "work")
        .map((v) => v.stepIndex + "-" + v.setIndex),
    );
    for (const result of req.results)
      if (!earlier.delete(result.stepIndex + "-" + result.setIndex))
        throw new InvalidInputError("Check completed sets.");
    done = req.results.length;
    for (const [idx, v] of segments.entries()) {
      if (idx < req.index || v.type === "rest") continue;
      const step = v.step;
      const seconds =
        idx === req.index && step.durationSec
          ? Math.min(step.durationSec, req.remaining ?? step.durationSec)
          : (step.durationSec ?? 0);
      add(
        v.stepIndex,
        v.setIndex,
        step.name,
        step.reps ?? 0,
        seconds,
        step.restSec || req.extraRestSec,
        null,
        "Set " + (v.setIndex + 1) + " of " + step.sets + " · " + step.notes,
        { pacing: step.pacing, exerciseId: step.exerciseId, priorSec: (step.durationSec ?? 0) - seconds },
      );
    }
  } else if (s.kind === "gym") {
    const exercises = s.exercises;
    const first = Math.max(
      0,
      exercises.findIndex((e) => e.id === req.focus),
    );
    for (const e of [...exercises.slice(first), ...exercises.slice(0, first)]) {
      done += e.sets.length;
      const planned = e.target?.sets ?? 3;
      const previous = e.sets.at(-1) ?? e.previous?.sets.at(-1);
      const reps = e.target?.repsMax ?? e.target?.repsMin ?? (e.target?.durationSec ? 0 : (previous?.reps ?? 10));
      const next = Math.max(-1, ...e.sets.map((t) => t.setIndex)) + 1;
      for (let j = e.sets.length; j < planned; j++) {
        add(
          e.order,
          next + j - e.sets.length,
          e.name,
          reps,
          reps ? 0 : (e.target?.durationSec ?? 0),
          e.target?.restSec ?? 90,
          previous?.weightKg ?? null,
          "Set " + (j + 1) + " of " + planned,
          { exerciseId: e.exerciseId, sessionExerciseId: e.id },
        );
      }
    }
    if (done !== req.count) throw new InvalidInputError("Wait for your phone sets to sync and refresh.");
  } else {
    done = Math.min(req.done ?? 0, req.index);
    for (const [i, step] of s.steps.entries()) {
      if (i < req.index) continue;
      add(
        i,
        0,
        step.name,
        0,
        i === req.index ? Math.min(req.remaining ?? step.durationSec, step.durationSec) : step.durationSec,
        req.extraRestSec,
        null,
        step.notes ?? "",
        { pacing: step.pacing, exerciseId: z.uuid().safeParse(step.exerciseId).data ?? null },
      );
    }
  }
  if (!items.length || items.length > 119) throw new InvalidInputError("Choose a session with 1–119 remaining sets.");
  const title = (flow?.name || s.templateName || "Pulse workout").slice(0, 160);
  const transfer = randomUUID();
  const steps = items.flatMap((v, i) =>
    v.breakSec && i < items.length - 1 ? [v, { name: "Rest", rest: true, seconds: v.breakSec, reps: 0 }] : [v],
  );
  return {
    transfer,
    workoutId: s.id,
    start,
    title,
    done,
    items,
    updated: Date.now(),
    status: "waiting",
    pulse: { version: s.version, results: req.results, totalMs: req.totalMs, flow: !!flow },
    workout: {
      id: "live-" + transfer,
      title,
      kind: flowKind.parse(s.kind),
      caption: "From phone · " + done + " done",
      steps,
    },
  };
}
