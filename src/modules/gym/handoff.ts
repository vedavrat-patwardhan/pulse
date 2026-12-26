import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { InvalidInputError } from "@/lib/errors";
import type { Recording } from "@/modules/wear/recording";
import type { FlowResult } from "@/modules/training/domain/flow";
import type { GymInput } from "./model";

const activeSchema = z.looseObject({
  id: z.string().min(1).max(200),
  d: localDateSchema,
  start: z.int().positive(),
  name: z.string().nullish(),
  routineIds: z.array(z.string()).optional(),
  cur: z.int().nonnegative().optional(),
  entries: z.array(
    z.looseObject({
      id: z.string(),
      target: z.looseObject({ restOff: z.boolean().optional(), restSec: z.number().nullish() }).nullish(),
      sets: z.array(
        z.looseObject({
          done: z.boolean().optional(),
          w: z.number().nullish(),
          r: z.number().nullish(),
          sec: z.number().nullish(),
          min: z.number().nullish(),
        }),
      ),
    }),
  ),
});
export const watchEvent = z.object({
  transfer: z.uuid(),
  id: z.uuid(),
  action: z.enum(["claim", "tick", "discard"]),
  seq: z.int().nonnegative().default(0),
  current: z.string().max(180).optional(),
  completed: z.int().min(0).max(119).optional(),
  paused: z.boolean().optional(),
  rest: z.boolean().optional(),
  remaining: z.int().min(0).max(86400).optional(),
  bpm: z.int().min(20).max(250).optional(),
  reps: z.int().min(0).max(1000).optional(),
  kg: z.number().min(0).max(1000).optional(),
});

export function buildHandoff(input: GymInput, raw: unknown, transfer: string, now: number) {
  const parsed = activeSchema.safeParse(raw);
  if (!parsed.success || parsed.data.editingWorkoutId)
    throw new InvalidInputError("Start a new Gym workout before sending it.");
  const a = parsed.data;
  if (a.start > now + 120000 || now - a.start > 20 * 3600000)
    throw new InvalidInputError("Check the workout start time.");
  const names = new Map(Object.entries(input.labels));
  for (const e of input.state.customEx ?? []) if (e.n) names.set(e.id, e.n);
  const items: Array<{
    i: number;
    j: number;
    name: string;
    reps: number;
    seconds: number;
    kg: number | null;
    rest: boolean;
    cue: string;
    breakSec: number;
    priorSec?: number;
    sessionExerciseId?: string;
    exerciseId?: string | null;
  }> = [];
  let done = 0;
  const order = a.entries.map((_, i) => (i + (a.cur ?? 0)) % a.entries.length);
  for (const i of order) {
    const e = a.entries[i];
    for (const [j, set] of e.sets.entries()) {
      if (set.done) {
        done++;
        continue;
      }
      const duration = Math.round(set.sec || (set.min ?? 0) * 60);
      const reps = duration ? 0 : Math.round(set.r ?? 0);
      if (
        set.sides ||
        set.drops ||
        set.clusters ||
        set.m ||
        set.km ||
        duration > 10800 ||
        duration < 0 ||
        reps > 200 ||
        reps < 0 ||
        (!duration && !reps)
      )
        throw new InvalidInputError(
          "Use ordinary rep or timed sets for watch handoff. Finish advanced or untargeted sets on your phone.",
        );
      const kg = set.w == null ? null : Math.round(set.w * (input.state.unit === "lb" ? 0.45359237 : 1) * 100) / 100;
      if (kg != null && (kg < 0 || kg > 1000)) throw new InvalidInputError("This weight is outside the watch range.");
      const name = (names.get(e.id) || "Exercise " + e.id).trim().slice(0, 160);
      items.push({
        i,
        j,
        name,
        reps,
        seconds: duration,
        kg,
        rest: false,
        cue: "Set " + (j + 1) + " of " + e.sets.length + (kg ? " · " + kg + " kg" : ""),
        breakSec: e.target?.restOff
          ? 0
          : Math.min(3600, Math.max(0, Math.round(e.target?.restSec ?? input.state.restSec ?? 90))),
      });
    }
  }
  if (!items.length || items.length > 119) throw new InvalidInputError("Choose a workout with 1–119 remaining sets.");
  const steps = items.flatMap((item, i) =>
    i < items.length - 1 && item.breakSec
      ? [item, { name: "Rest", rest: true, seconds: item.breakSec, reps: 0 }]
      : [item],
  );
  return {
    transfer,
    workoutId: a.id,
    start: a.start,
    title: a.name?.trim().slice(0, 160) || "Gym workout",
    done,
    items,
    workout: {
      id: "live-" + transfer,
      title: a.name?.trim().slice(0, 160) || "Gym workout",
      kind: "gym",
      caption: "From phone · " + done + " done",
      steps,
    },
  };
}
export type Handoff = ReturnType<typeof buildHandoff> & {
  pulse?: { version: number; results: FlowResult[]; totalMs: number; flow: boolean };
  event?: z.infer<typeof watchEvent>;
  updated: number;
  status: "waiting" | "running" | "finished" | "cancelled";
};
export function advanceHandoff(live: Handoff, event: z.infer<typeof watchEvent>, now: number): Handoff {
  if (
    live.transfer !== event.transfer ||
    live.status === "finished" ||
    live.status === "cancelled" ||
    (live.event && live.event.id !== event.id) ||
    (!live.event && event.action !== "claim")
  )
    throw new InvalidInputError("This handoff is no longer available.");
  if (event.action === "discard") return { ...live, status: "cancelled", updated: now };
  if (live.event && event.seq <= live.event.seq) return live;
  return { ...live, event, status: "running", updated: now };
}
export function combineWorkout(raw: unknown, live: Handoff, watch: Recording, pounds: boolean) {
  const a = activeSchema.parse(raw);
  const sets = watch.segments.filter((s) => !s.rest);
  if (
    a.id !== live.workoutId ||
    watch.id !== live.event?.id ||
    live.status !== "running" ||
    sets.length !== live.items.length ||
    watch.kind !== "gym" ||
    watch.start < a.start - 120000 ||
    watch.end < a.start ||
    watch.end - a.start > 86400000
  )
    throw new InvalidInputError("Watch session does not match the phone.");
  let time = watch.start,
    index = 0;
  for (const segment of watch.segments) {
    time += segment.seconds * 1000;
    if (segment.rest) continue;
    const item = live.items[index++];
    const target = a.entries[item.i]?.sets[item.j];
    if (!target || target.done || segment.name !== item.name) throw new InvalidInputError("The set order changed.");
    if (segment.skipped) {
      target.done = false;
      continue;
    }
    target.done = true;
    target.at = time;
    if (item.seconds) {
      target.sec = segment.seconds;
      delete target.min;
    } else target.r = segment.reps ?? item.reps;
    if (segment.kg != null) target.w = Math.round(segment.kg * (pounds ? 2.20462262 : 1) * 100) / 100;
  }
  for (const e of a.entries) e.sets = e.sets.filter((s) => s.done);
  a.entries = a.entries.filter((e) => e.sets.length);
  const vol = a.entries.reduce(
    (n, e) => n + e.sets.reduce((sum, s) => sum + (s.done ? (s.w ?? 0) * (s.r ?? 0) : 0), 0),
    0,
  );
  return { ...a, end: watch.end, vol, prs: [], _ts: Date.now() };
}
