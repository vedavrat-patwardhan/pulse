import { describe, expect, it } from "vitest";
import { workoutCue } from "@/components/pulse/training/coach-voice";

describe("spoken workout timing", () => {
  const phase = { key: "test", name: "Gentle breathing", startedAt: 0, seconds: 30 };
  it("speaks the breath direction on the first beat and counts to each phase length", () => {
    const breathing = { ...phase, pacing: { inSec: 4, outSec: 6 } };
    expect(Array.from({ length: 11 }, (_, second) => workoutCue(breathing, second))).toEqual([
      "Breathe in", "2", "3", "4", "Breathe out", "2", "3", "4", "5", "6", "Breathe in",
    ]);
  });
  it("announces the next step and counts down the last five seconds of a rest", () => {
    const rest = { ...phase, seconds: 15, rest: true, next: "Child’s pose", remainingSets: 3 };
    expect(workoutCue(rest, 0)).toEqual("3 sets remaining. Rest for 15 seconds. Next, Child’s pose.");
    expect(Array.from({ length: 6 }, (_, index) => workoutCue(rest, index + 10))).toEqual(["5", "4", "3", "2", "1", null]);
  });
});
