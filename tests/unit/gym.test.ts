import { describe, expect, it } from "vitest";
import { completedWorkouts, gymSchema, watchRoutines } from "@/modules/gym/model";

const state = {
  unit: "lb",
  restSec: 80,
  customEx: [{ id: "c1", n: "Row" }],
  week: { 1: ["a"] },
  dayPlan: { "2026-12-28": "b" },
  routines: [
    { id: "a", name: "Upper", ex: [{ id: "c1", sets: 2, reps: 10, restSec: 0 }] },
    { id: "b", name: "Core", ex: [{ id: "b1", sets: 2, sec: 40 }] },
  ],
  workouts: [
    {
      id: "w",
      d: "2026-12-26",
      start: 1798234200000,
      end: 1798234800000,
      entries: [
        {
          id: "c1",
          sets: [
            { w: 22, r: 6, done: true, phase: "warmup" },
            { done: false },
            { w: 40, r: 9, rpe: 8, drops: [{ w: 20, r: 6 }] },
          ],
        },
        { id: "b1", sets: [{ sides: { L: { r: 5 }, R: { r: 6 } } }] },
      ],
    },
  ],
};
const data = gymSchema.parse({ state, labels: { b1: "Plank" } });
describe("Gym bridge", () => {
  it("keeps set order, drops, sides, effort and converts pounds once", () => {
    const [w] = completedWorkouts(data, "Asia/Kolkata");
    expect(w.durationSec).toBe(600);
    expect(w.entries[0].sets).toMatchObject([
      { kind: "warmup", weightKg: 9.979, reps: 6 },
      { kind: "working", weightKg: 18.144, rpe: 8 },
      { kind: "drop", weightKg: 9.072 },
    ]);
    expect(w.entries[1].sets).toMatchObject([
      { notes: "L", reps: 5 },
      { notes: "R", reps: 6 },
    ]);
  });
  it("respects date overrides, zero rests and omits the final watch rest", () => {
    const [core, upper] = watchRoutines(data, "2026-12-28");
    expect(core.caption).toContain("Today");
    expect(core.steps.map((s) => s.seconds)).toEqual([40, 80, 40]);
    expect(upper.steps.map((s) => s.reps)).toEqual([10, 10]);
    expect(upper.caption).not.toContain("Today");
  });
  it("rejects duplicate workout references and invalid days", () => {
    expect(
      gymSchema.safeParse({ ...data, state: { ...state, workouts: [...state.workouts, ...state.workouts] } }).success,
    ).toBe(false);
    expect(
      gymSchema.safeParse({ ...data, state: { ...state, workouts: [{ ...state.workouts[0], d: "2026-02-30" }] } })
        .success,
    ).toBe(false);
  });
});

it("gives the six-week planner priority over weekdays, including a completed or skipped day", () => {
  const date = "2026-12-28";
  const plans = watchRoutines({ ...data, schedule: { [date]: [] } }, date);
  expect(plans.every((p) => !p.scheduled)).toBe(true);
  const queued = watchRoutines({ ...data, schedule: { [date]: ["a", "b"] } }, date);
  expect(queued.map((r) => r.id)).toEqual(["gym-a", "gym-b"]);
  expect(queued.every((p) => p.scheduled)).toBe(true);
});
