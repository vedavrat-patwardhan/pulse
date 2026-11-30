import { describe, expect, it } from "vitest";
import { describePr, prTimeline } from "@/modules/analytics/domain/pr";
import { runTotals, runWeekly } from "@/modules/analytics/domain/running";
import { sleepSummary } from "@/modules/analytics/domain/sleep";
import { bestE1rmByExercise, mainLifts, strengthProgression, type SetRecord } from "@/modules/analytics/domain/strength";

const set = (date: string, exerciseId: string, weightKg: number, reps: number, exercise = exerciseId): SetRecord => ({ date, exerciseId, exercise, weightKg, reps });

describe("strength progression", () => {
  const sets = [
    set("2026-11-23", "bench", 60, 8, "Bench press"), // 76.0
    set("2026-11-25", "bench", 62.5, 8, "Bench press"), // 79.2
    set("2026-12-01", "bench", 65, 5, "Bench press"), // 75.8
    set("2026-11-24", "squat", 80, 20), // reps > 12: no estimate
    set("2026-11-24", "row", 40, 10, "Row"),
  ];
  it("takes the best estimated 1RM per exercise per ISO week", () => {
    const bench = strengthProgression(sets).find((l) => l.exerciseId === "bench");
    expect(bench?.points).toEqual([
      { weekStart: "2026-11-23", e1rm: 79.2 },
      { weekStart: "2026-11-30", e1rm: 75.8 },
    ]);
    expect(bench?.sets).toBe(3);
  });
  it("skips sets with no usable estimate", () => {
    expect(strengthProgression(sets).some((l) => l.exerciseId === "squat")).toBe(false);
  });
  it("picks the most trained lifts", () => {
    expect(mainLifts(strengthProgression(sets), 1).map((l) => l.exerciseId)).toEqual(["bench"]);
  });
  it("finds the best per exercise over a period", () => {
    expect(bestE1rmByExercise(sets).get("bench")?.best).toBe(79.2);
  });
});

describe("running", () => {
  const runs = [
    { date: "2026-11-24", distanceM: 5000, durationSec: 1800 },
    { date: "2026-11-26", distanceM: 3000, durationSec: null },
    { date: "2026-12-02", distanceM: null, durationSec: 900 },
  ];
  it("sums what was recorded and derives pace only from runs that have both", () => {
    expect(runTotals(runs)).toEqual({ runs: 3, distanceM: 8000, durationSec: 2700, paceSecPerKm: 360 });
    expect(runTotals([])).toEqual({ runs: 0, distanceM: null, durationSec: null, paceSecPerKm: null });
  });
  it("buckets per ISO week, with empty weeks as null totals", () => {
    const w = runWeekly(runs, "2026-11-23", "2026-12-13");
    expect(w.map((x) => [x.weekStart, x.runs, x.distanceM])).toEqual([
      ["2026-11-23", 2, 8000],
      ["2026-11-30", 1, null],
      ["2026-12-07", 0, null],
    ]);
  });
});

describe("sleep summary", () => {
  it("averages existing nights and needs 3 for consistency", () => {
    const nights = [
      { durationMin: 420, bedtimeMinute: 22 * 60, wakeMinute: 5 * 60 },
      { durationMin: 480, bedtimeMinute: 22 * 60 + 30, wakeMinute: 6 * 60 },
    ];
    const s = sleepSummary(nights);
    expect(s).toMatchObject({ nights: 2, avgMin: 450 });
    expect(s.consistency.bedtimeSdMin).toBeNull();
    const s3 = sleepSummary([...nights, { durationMin: 450, bedtimeMinute: 22 * 60, wakeMinute: 5 * 60 + 30 }]);
    expect(s3.consistency.bedtimeSdMin).not.toBeNull();
  });
  it("is empty without nights", () => {
    expect(sleepSummary([])).toMatchObject({ nights: 0, avgMin: null });
  });
});

describe("PR timeline", () => {
  const prs = [
    { id: "1", exercise: "Bench press", type: "est_1rm", qualifier: "", value: 79.2, unit: "kg", achievedAt: "2026-11-25T10:00:00.000Z" },
    { id: "2", exercise: "Push-up", type: "max_reps", qualifier: "reps@bw", value: 22, unit: "reps", achievedAt: "2026-11-27T10:00:00.000Z" },
  ];
  it("lists newest first with readable text", () => {
    const t = prTimeline(prs, (iso) => iso.slice(0, 10));
    expect(t.map((p) => p.id)).toEqual(["2", "1"]);
    expect(t[1]?.text).toBe("Bench press: est. 1RM 79.2 kg");
    expect(t[0]?.text).toBe("Push-up: 22 reps (at bw)");
    expect(t[0]?.date).toBe("2026-11-27");
  });
  it("honours the limit and describes paces", () => {
    expect(prTimeline(prs, (i) => i, 1)).toHaveLength(1);
    expect(describePr({ exercise: "5 km", type: "fastest_pace", qualifier: "", value: 372, unit: "sec/km" })).toBe("5 km: fastest pace 6:12 /km");
  });
});
