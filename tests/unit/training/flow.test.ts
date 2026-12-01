import { describe, expect, it } from "vitest";
import { coachProgrammeSchema, flowSchema, flowSegments } from "@/modules/training/domain/flow";

describe("playable workout prescriptions", () => {
  it("places rests after the prescribed activity and ends on the final activity", () => {
    const flow = flowSchema.parse({
      name: "Morning workout",
      kind: "mobility",
      steps: [
        { name: "X", durationSec: 180, restSec: 60 },
        { name: "Y", durationSec: 120, restSec: 60 },
        { name: "Z", durationSec: 300 },
      ],
    });
    expect(flowSegments(flow).map((segment) => [segment.type, segment.durationSec])).toEqual([
      ["work", 180], ["rest", 60], ["work", 120], ["rest", 60], ["work", 300],
    ]);
  });

  it("waits for manual completion on reps and inserts rest between sets", () => {
    const flow = flowSchema.parse({
      name: "Push-ups",
      kind: "gym",
      steps: [{ name: "Push-ups", reps: 10, sets: 2, restSec: 30 }],
    });
    expect(flowSegments(flow).map(({ type, durationSec }) => [type, durationSec])).toEqual([
      ["work", null], ["rest", 30], ["work", null],
    ]);
  });

  it("rejects conflicting targets and duplicate scheduled days", () => {
    const step = { name: "Push-ups", reps: 10, durationSec: 30 };
    expect(flowSchema.safeParse({ name: "Workout", kind: "gym", steps: [step] }).success).toBe(false);
    const flow = { name: "Workout", kind: "gym", steps: [{ name: "Push-ups", reps: 10 }] };
    const day = { dayOffset: 0, flow };
    expect(coachProgrammeSchema.safeParse({ name: "Week", rationale: "Build consistency", days: [day, day] }).success).toBe(false);
  });
});
