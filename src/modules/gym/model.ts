import { z } from "zod";
import { localDateSchema, toDbDate } from "@/lib/local-date";
import { plannedToInstant } from "@/lib/time";

const id = z.string().min(1).max(200);
const name = z.string().max(500).nullish();
const value = z.number().finite().nullish();
const metrics = z.object({
  w: value,
  r: value,
  sec: value,
  m: value,
  min: value,
  km: value,
  rpe: value,
  rir: value,
  done: z.boolean().nullish(),
  failure: z.boolean().nullish(),
  warmup: z.boolean().nullish(),
  phase: name,
  side: name,
});
const row = metrics.extend({
  drops: z.array(metrics).nullish(),
  sides: z.object({ L: metrics.nullish(), R: metrics.nullish() }).nullish(),
});
const workout = z.object({
  id,
  name,
  d: localDateSchema,
  start: value,
  end: value,
  note: z.string().nullish(),
  entries: z.array(z.object({ id, sets: z.array(row), note: z.string().nullish() })),
});
const slot = z.object({
  id,
  sets: value,
  reps: value,
  sec: value,
  restSec: value,
  restOff: z.boolean().nullish(),
  rest: value,
  note: z.string().nullish(),
});
const routine = z.object({ id, name, ex: z.array(slot) });
export const gymSchema = z
  .object({
    baseRev: z.int().nonnegative().optional(),
    baseWid: name,
    schedule: z.record(localDateSchema, z.array(id)).optional(),
    labels: z.record(id, z.string().max(500)),
    state: z.object({
      workouts: z.array(workout).max(5000),
      routines: z.array(routine).max(2000),
      unit: z.enum(["kg", "lb"]).optional(),
      _wid: name,
      restSec: value,
      customEx: z.array(z.object({ id, n: name })).optional(),
      dayPlan: z.record(z.string(), z.string().nullish()).optional(),
      dayPlanIds: z.record(z.string(), z.array(id)).optional(),
      week: z.record(z.string(), z.union([z.array(id), id]).nullish()).optional(),
    }),
  })
  .refine((d) => new Set(d.state.workouts.map((w) => w.id)).size === d.state.workouts.length);
export type GymInput = z.infer<typeof gymSchema>;
type Metrics = z.infer<typeof metrics>;

function names({ labels, state }: GymInput) {
  const map = new Map(Object.entries(labels));
  for (const ex of state.customEx ?? []) if (ex.n) map.set(ex.id, ex.n);
  return (key: string) => (map.get(key)?.trim() || "Exercise " + key).slice(0, 160);
}

function bounded(v: number | null | undefined, max: number) {
  return v != null && v >= 0 && v <= max ? v : null;
}
function integer(v: number | null | undefined, max: number) {
  const n = bounded(v, max);
  return n == null ? null : Math.round(n);
}

export function completedWorkouts(data: GymInput, tz: string) {
  const exercise = names(data);
  function set(s: Metrics, drop = false) {
    const weight = bounded(s.w, 5000);
    const kind = drop ? "drop" : s.phase === "warmup" || s.warmup ? "warmup" : s.failure ? "failure" : "working";
    return {
      kind: kind as "drop" | "warmup" | "failure" | "working",
      reps: integer(s.r, 100000),
      weightKg: weight != null && data.state.unit === "lb" ? Math.round(weight * 453.59237) / 1000 : weight,
      durationSec: integer(s.sec ?? (s.min == null ? null : s.min * 60), 86400),
      distanceM: bounded(s.m ?? (s.km == null ? null : s.km * 1000), 1000000),
      rpe: bounded(s.rpe, 10),
      notes: [s.side, s.rir == null ? null : s.rir + " RIR"].filter(Boolean).join(" · ") || null,
    };
  }
  return data.state.workouts.map((w) => {
    const start = bounded(w.start, 32503680000000);
    const end = bounded(w.end, 32503680000000);
    const startedAt = start ? new Date(start) : plannedToInstant(w.d, 720, tz);
    const endedAt = start && end && end >= start && end - start <= 86400000 ? new Date(end) : null;
    return {
      externalId: w.id,
      localDate: toDbDate(w.d),
      startedAt,
      endedAt,
      durationSec: endedAt ? Math.round((endedAt.getTime() - startedAt.getTime()) / 1000) : null,
      notes: w.note?.slice(0, 2000) || null,
      prescription: { workoutTitle: w.name?.trim().slice(0, 160) || "Gym workout", gymId: w.id, timeUnknown: !start },
      entries: w.entries
        .map((e) => ({
          name: exercise(e.id),
          notes: e.note?.slice(0, 1000) || null,
          sets: e.sets.flatMap((s) => {
            if (s.done === false) return [];
            const sides = (["L", "R"] as const).flatMap((side) => {
              const limb = s.sides?.[side];
              return limb && limb.done !== false ? [set({ ...s, ...limb, side })] : [];
            });
            return [...(sides.length ? sides : [set(s)]), ...(s.drops ?? []).map((d) => set(d, true))];
          }),
        }))
        .filter((e) => e.sets.length),
    };
  });
}

export function gymPlans(data: GymInput, date: string) {
  const exercise = names(data);
  const s = data.state;
  const weekday = s.week?.[toDbDate(date).getUTCDay()];
  const override = s.dayPlan?.[date];
  const multi = s.dayPlanIds?.[date];
  const ids =
    data.schedule?.[date] ??
    (override === "rest"
      ? []
      : override
        ? multi?.[0] === override
          ? multi
          : [override]
        : Array.isArray(weekday)
          ? weekday
          : weekday
            ? [weekday]
            : []);
  const rank = new Map(ids.map((key, i) => [key, i]));
  return [...s.routines]
    .sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
    .map((r) => ({
      id: "gym-" + r.id,
      title: r.name?.slice(0, 160) || "Gym routine",
      scheduled: rank.has(r.id),
      exercises: r.ex.map((e) => ({
        name: exercise(e.id),
        notes: e.note?.slice(0, 120) ?? "",
        sets: integer(e.sets, 60) ?? 1,
        repsMin: integer(e.reps, 1000),
        repsMax: integer(e.reps, 1000),
        seconds: integer(e.sec, 10800),
        restSec: e.restOff ? 0 : (integer(e.restSec ?? e.rest ?? s.restSec, 3600) ?? 90),
      })),
    }));
}

export type GymPlan = ReturnType<typeof gymPlans>[number];

export function watchRoutines(data: GymInput, date: string) {
  const list = gymPlans(data, date);
  const result = [];
  for (const routine of list) {
    if (result.length === 12) break;
    if (routine.exercises.some(e => !e.seconds && (!e.repsMax || e.repsMax > 200))) continue;
    const steps = [];
    for (const e of routine.exercises) {
      for (let i = 0; i < e.sets; i++) {
        steps.push({ name: e.name, seconds: e.seconds ?? 0, reps: e.seconds ? 0 : e.repsMax ?? 0, rest: false, cue: e.notes });
        if (e.restSec) steps.push({ name: "Rest", seconds: e.restSec, reps: 0, rest: true });
      }
      if (steps.length > 120) break;
    }
    if (steps.at(-1)?.rest) steps.pop();
    if (steps.length && steps.length <= 119)
      result.push({
        id: routine.id,
        title: routine.title,
        scheduled: routine.scheduled,
        caption: routine.scheduled ? "Today · Gym" : "Gym routine",
        kind: "gym" as const,
        steps,
      });
  }
  return result;
}
