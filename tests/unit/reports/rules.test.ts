import { describe, expect, it } from "vitest";
import { buildStatements } from "@/modules/reports/domain/rules";
import type { PeriodStats } from "@/modules/reports/domain/stats";

const blank = (over: Partial<PeriodStats> = {}): PeriodStats => ({
  from: "2026-11-23",
  to: "2026-11-29",
  days: 7,
  vacationDays: 0,
  adherence: { completed: 0, planned: 0, pct: null, daysCounted: 0 },
  workouts: { planned: 0, completed: 0 },
  gymSessions: 0,
  run: { runs: 0, distanceM: null, durationSec: null, paceSecPerKm: null },
  lifts: [],
  protein: { avgG: null, days: 0, inBand: null, band: null },
  kcal: { avg: null, days: 0, inBand: null },
  water: { avgMl: null, days: 0, atTarget: null },
  steps: { avg: null, days: 0, atTarget: null },
  sleep: { avgMin: null, nights: 0, inBand: null, targetMinMin: null, bedtimeSdMin: null, wakeSdMin: null },
  recovery: { avg: null, days: 0 },
  pain: { days: 0, maxIntensity: null, area: null },
  weight: { days: 0, avgKg: null, avgPrevWeekKg: null, trend: "not enough data" },
  ...over,
});
const texts = (l: Array<{ text: string }>) => l.map((s) => s.text);

describe("count rules (protein)", () => {
  const cur = blank({ protein: { avgG: 128, days: 7, inBand: { met: 4, of: 7 }, band: { min: 130, max: 145 } } });
  it("says what happened and what changed, factually", () => {
    const prev = blank({ protein: { avgG: 110, days: 7, inBand: { met: 2, of: 7 }, band: null } });
    const s = buildStatements(cur, prev, "week");
    expect(texts(s.improving)).toContain("Protein target met 4 of 7 days, up from 2.");
    expect(s.needsAttention).toHaveLength(0);
  });
  it("goes under needs attention when the share fell", () => {
    const prev = blank({ protein: { avgG: 140, days: 7, inBand: { met: 6, of: 7 }, band: null } });
    expect(texts(buildStatements(cur, prev, "week").needsAttention)).toContain("Protein target met 4 of 7 days, down from 6.");
  });
  it("is neutral when about the same and at least half the days", () => {
    const prev = blank({ protein: { avgG: 128, days: 7, inBand: { met: 4, of: 7 }, band: null } });
    const s = buildStatements(cur, prev, "week");
    expect(texts(s.overview)).toContain("Protein target met 4 of 7 days, same as before (4).");
    expect(s.improving).toHaveLength(0);
    expect(s.needsAttention).toHaveLength(0);
  });
  it("flags a low share with nothing to compare against", () => {
    const low = blank({ protein: { avgG: 100, days: 7, inBand: { met: 2, of: 7 }, band: null } });
    expect(texts(buildStatements(low, null, "week").needsAttention)).toContain("Protein target met 2 of 7 days.");
  });
  it("does not compare against a previous period with too few days", () => {
    const thin = blank({ protein: { avgG: 140, days: 2, inBand: { met: 2, of: 2 }, band: null } });
    expect(texts(buildStatements(cur, thin, "week").overview)).toContain("Protein target met 4 of 7 days.");
  });
  it("says 'not enough data' instead of guessing", () => {
    const few = blank({ protein: { avgG: 130, days: 2, inBand: { met: 2, of: 2 }, band: null } });
    const s = buildStatements(few, null, "week");
    expect(texts(s.notEnoughData)).toContain("Protein target met: only 2 days with data, not enough to report on.");
    expect(s.improving.concat(s.needsAttention)).toHaveLength(0);
  });
  it("needs more days in a month", () => {
    const m = blank({ protein: { avgG: 130, days: 6, inBand: { met: 6, of: 6 }, band: null } });
    expect(buildStatements(m, null, "month").notEnoughData.filter((x) => x.id === "protein")).toHaveLength(1);
  });
  it("asks for a target when there is data but no target", () => {
    const none = blank({ protein: { avgG: 120, days: 5, inBand: null, band: null } });
    expect(texts(buildStatements(none, null, "week").notEnoughData)).toContain("Set a protein target to see how often it is met.");
  });
  it("says nothing when there is no data and no target", () => {
    const s = buildStatements(blank(), null, "week");
    expect(s.notEnoughData.filter((x) => x.id.startsWith("protein"))).toHaveLength(0);
  });
});

describe("adherence and workouts", () => {
  it("compares adherence percentages", () => {
    const cur = blank({ adherence: { completed: 18, planned: 22, pct: 82, daysCounted: 6 } });
    const prev = blank({ adherence: { completed: 14, planned: 21, pct: 67, daysCounted: 7 } });
    expect(texts(buildStatements(cur, prev, "week").improving)).toContain("Completed 18 of 22 planned activities (82%), up from 67%.");
    expect(texts(buildStatements(prev, cur, "week").needsAttention)).toContain("Completed 14 of 21 planned activities (67%), down from 82%.");
  });
  it("reports not enough data without a plan", () => {
    expect(texts(buildStatements(blank(), null, "week").notEnoughData)).toContain("No planned activities to measure adherence against.");
  });
  it("flags low workout consistency and praises nothing", () => {
    const cur = blank({ workouts: { planned: 4, completed: 1 } });
    const s = buildStatements(cur, null, "week");
    expect(texts(s.needsAttention)).toContain("Completed 1 of 4 planned workouts.");
    const all = [...s.improving, ...s.needsAttention, ...s.overview, ...s.notEnoughData].map((x) => x.text).join(" ");
    expect(all).not.toMatch(/great|well done|amazing|congrat|excellent|crush/i);
  });
});

describe("running", () => {
  it("applies the 10% weekly increase guideline", () => {
    const cur = blank({ run: { runs: 3, distanceM: 13_000, durationSec: 4800, paceSecPerKm: 369 } });
    const prev = blank({ run: { runs: 3, distanceM: 10_000, durationSec: 3800, paceSecPerKm: 380 } });
    const s = buildStatements(cur, prev, "week");
    expect(texts(s.needsAttention)[0]).toContain("Run distance rose 30% on last week (10 km to 13 km)");
    expect(texts(s.improving)).toContain("Average run pace 6:09 /km, faster than 6:20 /km.");
  });
  it("calls a modest rise an improvement", () => {
    const cur = blank({ run: { runs: 2, distanceM: 10_500, durationSec: null, paceSecPerKm: null } });
    const prev = blank({ run: { runs: 2, distanceM: 10_000, durationSec: null, paceSecPerKm: null } });
    expect(texts(buildStatements(cur, prev, "week").improving)).toContain("Run distance 10.5 km, up from 10 km.");
  });
  it("describes volume neutrally with nothing to compare", () => {
    const cur = blank({ run: { runs: 2, distanceM: 8000, durationSec: 2900, paceSecPerKm: 362 } });
    expect(texts(buildStatements(cur, null, "week").overview)).toContain("Running: 2 runs, 8 km, average pace 6:02 /km.");
  });
});

describe("strength", () => {
  const lift = (best: number) => [{ exerciseId: "bench", exercise: "Bench press", best }];
  it("improving when the best estimated 1RM rose", () => {
    expect(texts(buildStatements(blank({ lifts: lift(65) }), blank({ lifts: lift(60) }), "week").improving)).toContain("Bench press: best est. 1RM 65 kg, up from 60 kg.");
  });
  it("needs attention only for a drop of 5% or more", () => {
    expect(texts(buildStatements(blank({ lifts: lift(56) }), blank({ lifts: lift(60) }), "week").needsAttention)).toHaveLength(1);
    const s = buildStatements(blank({ lifts: lift(59) }), blank({ lifts: lift(60) }), "week");
    expect(s.needsAttention).toHaveLength(0);
    expect(texts(s.overview)).toContain("Bench press: best est. 1RM 59 kg, about the same as 60 kg.");
  });
});

describe("sleep", () => {
  it("flags an average below the target minimum", () => {
    const cur = blank({ sleep: { avgMin: 370, nights: 5, inBand: { met: 1, of: 5 }, targetMinMin: 420, bedtimeSdMin: null, wakeSdMin: null } });
    const t = texts(buildStatements(cur, null, "week").needsAttention);
    expect(t).toContain("Sleep averaged 6h 10m across 5 nights, below your 7h target minimum.");
    expect(t).toContain("Sleep within target range on 1 of 5 nights.");
  });
  it("is not enough data with 2 nights", () => {
    const cur = blank({ sleep: { avgMin: 400, nights: 2, inBand: null, targetMinMin: null, bedtimeSdMin: null, wakeSdMin: null } });
    expect(texts(buildStatements(cur, null, "week").notEnoughData)).toContain("Sleep: only 2 nights logged, not enough to report on.");
  });
  it("compares bedtime regularity", () => {
    const mk = (sd: number) => blank({ sleep: { avgMin: null, nights: 0, inBand: null, targetMinMin: null, bedtimeSdMin: sd, wakeSdMin: null } });
    expect(texts(buildStatements(mk(25), mk(50), "week").improving)).toContain("Bedtime varied by about 25 min (fairly regular), down from 50 min.");
    expect(texts(buildStatements(mk(60), mk(30), "week").needsAttention)).toHaveLength(1);
  });
});

describe("recovery, pain, weight, measurements", () => {
  it("compares check-in recovery scores with enough check-ins", () => {
    const mk = (avg: number, days: number) => blank({ recovery: { avg, days } });
    expect(texts(buildStatements(mk(3.8, 5), mk(3.2, 6), "week").improving)).toContain("Check-in recovery score 3.8 of 5 across 5 check-ins, up from 3.2.");
    expect(buildStatements(mk(3.8, 2), null, "week").notEnoughData.filter((x) => x.id === "recovery")).toHaveLength(1);
  });
  it("states pain facts, suggesting a professional only at intensity 7+", () => {
    const mk = (days: number, max: number) => blank({ pain: { days, maxIntensity: max, area: "lower_back" } });
    expect(texts(buildStatements(mk(1, 3), null, "week").overview)).toContain("Pain logged on 1 day; highest 3 of 10 (lower back).");
    expect(texts(buildStatements(mk(4, 5), null, "week").needsAttention)).toEqual(["Pain logged on 4 days; highest 5 of 10 (lower back)."]);
    expect(texts(buildStatements(mk(1, 8), null, "week").needsAttention)[0]).toContain("A professional assessment may be worth considering.");
    expect(buildStatements(blank(), null, "week").needsAttention.some((s) => s.id === "pain")).toBe(false);
  });
  it("gates the weight trend", () => {
    const thin = blank({ weight: { days: 6, avgKg: null, avgPrevWeekKg: null, trend: "not enough data" } });
    expect(texts(buildStatements(thin, null, "week").notEnoughData)).toContain("Weight: not enough readings for a trend yet (it needs 14 days with readings).");
    const ok = blank({ weight: { days: 20, avgKg: 78.2, avgPrevWeekKg: 78.9, trend: "down" } });
    expect(texts(buildStatements(ok, null, "week").overview)).toContain("Weight trend: down. 7-day average 78.2 kg, 0.7 kg lower than a week earlier.");
    expect(texts(buildStatements(blank(), null, "week").notEnoughData).some((t) => t.startsWith("Weight"))).toBe(false);
  });
  it("lists measurement changes without judging them", () => {
    const s = buildStatements(blank(), null, "month", [
      { label: "Waist (navel)", currentCm: 88, deltaCm: -1.2 },
      { label: "Hips", currentCm: 98, deltaCm: null },
    ]);
    expect(texts(s.overview)).toContain("Waist (navel): 88 cm, 1.2 cm less than at the end of last month.");
    expect(texts(s.overview)).toContain("Hips: 98 cm, no earlier reading to compare with.");
  });
  it("lists averages with their day counts", () => {
    const cur = blank({ protein: { avgG: 128.4, days: 6, inBand: null, band: null }, steps: { avg: 7421, days: 7, atTarget: null } });
    const t = texts(buildStatements(cur, null, "week").overview);
    expect(t).toContain("Average protein 128 g (6 of 7 days with data).");
    expect(t).toContain("Average steps 7,421 (7 of 7 days with data).");
  });
});
