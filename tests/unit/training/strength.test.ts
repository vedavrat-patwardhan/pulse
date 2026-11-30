import { describe, expect, it } from "vitest";
import {
  detectPRs,
  estimate1RM,
  sessionVolume,
  setVolume,
  suggestProgression,
  type ProgressionRule,
} from "@/modules/training/domain/strength";

describe("estimate1RM (Epley)", () => {
  it("computes weight x (1 + reps/30)", () => {
    expect(estimate1RM(60, 10)).toBe(80);
    expect(estimate1RM(100, 1)).toBe(100);
  });
  it("is null above 12 reps or with missing/invalid input", () => {
    expect(estimate1RM(40, 13)).toBeNull();
    expect(estimate1RM(null, 8)).toBeNull();
    expect(estimate1RM(40, null)).toBeNull();
    expect(estimate1RM(0, 8)).toBeNull();
    expect(estimate1RM(40, 0)).toBeNull();
  });
});

describe("volume", () => {
  it("multiplies weight by reps and is null without a load", () => {
    expect(setVolume({ weightKg: 20, reps: 12 })).toBe(240);
    expect(setVolume({ weightKg: null, reps: 12 })).toBeNull();
  });
  it("sums loaded sets, null when none", () => {
    expect(sessionVolume([{ weightKg: 20, reps: 10 }, { weightKg: 22.5, reps: 8 }, { weightKg: null, reps: 15 }])).toBe(380);
    expect(sessionVolume([{ weightKg: null, reps: 15 }])).toBeNull();
  });
});

describe("detectPRs", () => {
  const history = [
    { weightKg: 20, reps: 10 },
    { weightKg: 22.5, reps: 8 },
  ];
  it("finds max weight, est 1RM and max reps at that weight", () => {
    const hits = detectPRs(history, { weightKg: 25, reps: 8 });
    const types = hits.map((h) => h.type);
    expect(types).toContain("max_weight");
    expect(types).toContain("est_1rm");
    const reps = hits.find((h) => h.type === "max_reps");
    expect(reps?.qualifier).toBe("reps@25kg");
    expect(reps?.previous).toBeNull();
    expect(hits.find((h) => h.type === "max_weight")?.previous).toBe(22.5);
  });
  it("reports nothing when no record is beaten", () => {
    expect(detectPRs(history, { weightKg: 20, reps: 8 })).toEqual([]);
  });
  it("max reps compares only at the same load", () => {
    const hits = detectPRs(history, { weightKg: 20, reps: 12 });
    expect(hits.map((h) => h.type)).toEqual(["max_reps"]);
    expect(hits[0]).toMatchObject({ qualifier: "reps@20kg", value: 12, previous: 10 });
  });
  it("handles bodyweight reps and timed holds", () => {
    const bw = detectPRs([{ weightKg: null, reps: 10 }], { weightKg: null, reps: 12 });
    expect(bw).toEqual([{ type: "max_reps", qualifier: "reps@bw", value: 12, unit: "reps", previous: 10 }]);
    const t = detectPRs([{ weightKg: null, reps: null, durationSec: 30 }], { weightKg: null, reps: null, durationSec: 45 });
    expect(t).toEqual([{ type: "max_duration", qualifier: "", value: 45, unit: "sec", previous: 30 }]);
  });
  it("marks a first-ever set as a baseline (previous null)", () => {
    expect(detectPRs([], { weightKg: 10, reps: 10 }).every((h) => h.previous === null)).toBe(true);
  });
  it("no est 1RM above 12 reps", () => {
    expect(detectPRs([], { weightKg: 10, reps: 15 }).some((h) => h.type === "est_1rm")).toBe(false);
  });
});

describe("suggestProgression (double progression)", () => {
  const rule: ProgressionRule = { type: "double_progression", incrementKg: 2.5, maxRpe: 8 };
  const target = { sets: 3, repsMin: 8, repsMax: 12 };
  const sets = (reps: number[], weight = 20, rpe = 7) => reps.map((r) => ({ weightKg: weight, reps: r, rpe }));

  it("adds weight when every set hits the top of the range at a fine effort", () => {
    const s = suggestProgression(sets([12, 12, 12]), target, rule);
    expect(s.kind).toBe("increase_weight");
    expect(s.weightKg).toBe(22.5);
    expect(s.text).toContain("22.5 kg");
  });
  it("keeps the weight and aims for one more rep otherwise", () => {
    const s = suggestProgression(sets([12, 10, 9]), target, rule);
    expect(s).toMatchObject({ kind: "add_rep", weightKg: 20, reps: 10 });
  });
  it("holds when reps are there but the effort was too high", () => {
    expect(suggestProgression(sets([12, 12, 12], 20, 9), target, rule).kind).toBe("hold");
  });
  it("does not increase if fewer sets than prescribed were done", () => {
    expect(suggestProgression(sets([12, 12]), target, rule).kind).toBe("add_rep");
  });
  it("respects a weight ceiling", () => {
    const capped = { ...rule, maxWeightKg: 20 };
    expect(suggestProgression(sets([12, 12, 12]), target, capped).kind).toBe("hold");
  });
  it("bodyweight progresses by reps", () => {
    const s = suggestProgression([{ weightKg: null, reps: 12, rpe: 7 }, { weightKg: null, reps: 12, rpe: 7 }, { weightKg: null, reps: 12, rpe: 7 }], target, null);
    expect(s).toMatchObject({ kind: "add_rep", reps: 13 });
  });
  it("timed holds add a few seconds once reached", () => {
    const held = [30, 30, 30].map((d) => ({ weightKg: null, reps: null, durationSec: d, rpe: 6 }));
    expect(suggestProgression(held, { sets: 3, repsMin: null, repsMax: null, durationSec: 30 }, null)).toMatchObject({ kind: "increase_time", durationSec: 35 });
  });
  it("returns none without history", () => {
    expect(suggestProgression([], target, rule).kind).toBe("none");
  });
});
