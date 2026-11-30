import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  describeRunPrescription,
  formatClock,
  formatPace,
  intervalAt,
  pace,
  runProgressionGuard,
  totalRunSec,
} from "@/modules/training/domain/run";

describe("pace", () => {
  it("derives sec/km and km/h", () => {
    expect(pace(5000, 1800)).toEqual({ secPerKm: 360, kmh: 10 });
    expect(formatPace(372)).toBe("6:12");
  });
  it("is null when data is missing or not positive", () => {
    expect(pace(null, 1800)).toBeNull();
    expect(pace(5000, undefined)).toBeNull();
    expect(pace(0, 100)).toBeNull();
    expect(pace(1000, 0)).toBeNull();
  });
});

describe("runProgressionGuard", () => {
  it("allows up to +10% on last week", () => {
    expect(runProgressionGuard({ lastWeeksRunSec: [300, 600], proposedSec: 660, recentPain: [] }).allowed).toBe(true);
    const over = runProgressionGuard({ lastWeeksRunSec: [600], proposedSec: 661, recentPain: [] });
    expect(over).toMatchObject({ allowed: false, reason: "over_cap", maxAllowedSec: 660 });
  });
  it("blocks an increase after shin/calf/foot pain in the last week", () => {
    const r = runProgressionGuard({ lastWeeksRunSec: [600], proposedSec: 630, recentPain: [{ area: "shin", intensity: 3 }] });
    expect(r).toMatchObject({ allowed: false, reason: "pain" });
    expect(runProgressionGuard({ lastWeeksRunSec: [600], proposedSec: 630, recentPain: [{ area: "calf", intensity: 2 }] }).allowed).toBe(false);
    expect(runProgressionGuard({ lastWeeksRunSec: [600], proposedSec: 630, recentPain: [{ area: "foot_arch", intensity: 2 }] }).allowed).toBe(false);
  });
  it("ignores unrelated pain and still lets a hold or reduction through", () => {
    expect(runProgressionGuard({ lastWeeksRunSec: [600], proposedSec: 630, recentPain: [{ area: "neck", intensity: 6 }] }).allowed).toBe(true);
    expect(runProgressionGuard({ lastWeeksRunSec: [600], proposedSec: 600, recentPain: [{ area: "shin", intensity: 5 }] }).allowed).toBe(true);
  });
  it("has no cap without a previous week", () => {
    expect(runProgressionGuard({ lastWeeksRunSec: [], proposedSec: 360, recentPain: [] })).toMatchObject({ allowed: true, maxAllowedSec: null });
  });
});

describe("interval timeline", () => {
  const rx = {
    blocks: [
      { type: "warmup" as const, sec: 300 },
      { type: "run" as const, sec: 60 },
      { type: "walk" as const, sec: 120 },
      { type: "cooldown" as const, sec: 300 },
    ],
    repeat: 6,
  };
  const tl = buildTimeline(rx);

  it("flattens with offsets: warm-up once, body repeated, cool-down once", () => {
    expect(tl.intervals).toHaveLength(14);
    expect(tl.intervals[0]).toMatchObject({ type: "warmup", startSec: 0 });
    expect(tl.intervals[1]).toMatchObject({ type: "run", startSec: 300 });
    expect(tl.intervals[2]).toMatchObject({ type: "walk", startSec: 360 });
    expect(tl.intervals[13]).toMatchObject({ type: "cooldown", startSec: 300 + 6 * 180 });
    expect(tl.totalSec).toBe(300 + 6 * 180 + 300);
    expect(totalRunSec(rx)).toBe(360);
  });
  it("finds the interval at an elapsed time", () => {
    expect(intervalAt(tl, 0)).toMatchObject({ index: 0, type: "warmup", remainingSec: 300, next: { type: "run", sec: 60 } });
    expect(intervalAt(tl, 310)).toMatchObject({ index: 1, type: "run", remainingSec: 50, next: { type: "walk", sec: 120 } });
    expect(intervalAt(tl, 360)).toMatchObject({ index: 2, type: "walk" });
  });
  it("reports done after the end and handles an empty plan", () => {
    expect(intervalAt(tl, tl.totalSec + 5)).toMatchObject({ done: true, remainingSec: 0, next: null });
    expect(intervalAt(buildTimeline({ blocks: [] }), 10)).toBeNull();
  });
  it("describes a prescription in words", () => {
    expect(describeRunPrescription(rx)).toBe("6 x (1:00 run / 2:00 walk), 5 min warm-up and cool-down");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(65)).toBe("1:05");
  });
});
