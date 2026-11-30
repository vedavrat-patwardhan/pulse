import { describe, expect, it } from "vitest";
import { computePeriodStats, type DayFacts, type PeriodInputs } from "@/modules/reports/domain/compute";
import { comparisonPeriod, monthTitle, recentMonths, recentWeeks, weekTitle } from "@/modules/reports/domain/periods";
import { EMPTY_TARGETS } from "@/modules/analytics/domain/targets";
import { monthlyReportSchema, weeklyReportSchema } from "@/modules/reports/schemas";

const targets = { ...EMPTY_TARGETS, proteinMinG: 130, proteinMaxG: 145, waterTargetMl: 2500, stepsTarget: 8000, sleepTargetMinMin: 420, sleepTargetMaxMin: 540 };

const day = (date: string, over: Partial<DayFacts> = {}): DayFacts => ({
  date, plannedCount: 0, completedCount: 0, skippedCount: 0, proteinG: null, kcal: null, waterMl: null, sleepMin: null, steps: null, ...over,
});

const week = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];

const inputs = (over: Partial<PeriodInputs> = {}): PeriodInputs => ({
  from: "2026-11-23",
  to: "2026-11-29",
  today: "2026-12-05",
  days: week.map((d) => day(d)),
  weightSeries: [],
  sessions: [],
  runs: [],
  sets: [],
  workouts: [],
  nights: [],
  recoveryScores: [],
  pain: [],
  targetsOn: () => targets,
  ...over,
});

describe("computePeriodStats", () => {
  it("keeps a week with no data null, not zero", () => {
    const s = computePeriodStats(inputs());
    expect(s.protein).toMatchObject({ avgG: null, days: 0, inBand: null });
    expect(s.water.avgMl).toBeNull();
    expect(s.sleep).toMatchObject({ avgMin: null, nights: 0, inBand: null });
    expect(s.adherence.pct).toBeNull();
    expect(s.run).toMatchObject({ runs: 0, distanceM: null });
    expect(s.weight.trend).toBe("not enough data");
    expect(s.days).toBe(7);
  });

  it("counts target days only over days with data", () => {
    const proteins = [135, 100, null, 150, 140, null, 131];
    const s = computePeriodStats(inputs({ days: week.map((d, i) => day(d, { proteinG: proteins[i] ?? null, waterMl: i < 3 ? 2600 : null, steps: i === 0 ? 9000 : null })) }));
    expect(s.protein.days).toBe(5);
    expect(s.protein.inBand).toEqual({ met: 3, of: 5 });
    expect(s.protein.avgG).toBeCloseTo(131.2, 1);
    expect(s.water.atTarget).toEqual({ met: 3, of: 3 });
    expect(s.steps.atTarget).toEqual({ met: 1, of: 1 });
  });

  it("scores adherence only over finished days with a plan", () => {
    const s = computePeriodStats(
      inputs({ today: "2026-11-27", days: week.map((d, i) => day(d, i < 5 ? { plannedCount: 10, completedCount: 8 } : {})) }),
    );
    // today (11-27) and the days after are excluded
    expect(s.adherence).toMatchObject({ planned: 40, completed: 32, pct: 80, daysCounted: 4 });
  });

  it("counts workouts on finished days; optional ones only once decided", () => {
    const s = computePeriodStats(
      inputs({
        today: "2026-12-05",
        workouts: [
          { date: "2026-11-24", status: "completed", isOptional: false },
          { date: "2026-11-26", status: "skipped", isOptional: false },
          { date: "2026-11-28", status: "upcoming", isOptional: true }, // never started: not counted
          { date: "2026-11-29", status: "upcoming", isOptional: false }, // missed
        ],
      }),
    );
    expect(s.workouts).toEqual({ planned: 3, completed: 1 });
  });

  it("derives lifts, runs and sessions", () => {
    const s = computePeriodStats(
      inputs({
        sessions: [{ date: "2026-11-24", kind: "gym" }, { date: "2026-11-25", kind: "run" }, { date: "2026-11-26", kind: "gym" }],
        runs: [{ date: "2026-11-25", distanceM: 5000, durationSec: 1800 }],
        sets: [
          { date: "2026-11-24", exerciseId: "bench", exercise: "Bench press", weightKg: 60, reps: 8 },
          { date: "2026-11-26", exerciseId: "bench", exercise: "Bench press", weightKg: 62.5, reps: 8 },
        ],
      }),
    );
    expect(s.gymSessions).toBe(2);
    expect(s.run).toMatchObject({ runs: 1, distanceM: 5000, paceSecPerKm: 360 });
    expect(s.lifts).toEqual([{ exerciseId: "bench", exercise: "Bench press", best: 79.2 }]);
  });

  it("summarises sleep, recovery and pain", () => {
    const s = computePeriodStats(
      inputs({
        days: week.map((d, i) => day(d, { sleepMin: i < 4 ? [400, 450, 480, 360][i] : null })),
        nights: [
          { durationMin: 400, bedtimeMinute: 1320, wakeMinute: 300 },
          { durationMin: 450, bedtimeMinute: 1350, wakeMinute: 330 },
          { durationMin: 480, bedtimeMinute: 1320, wakeMinute: 330 },
        ],
        recoveryScores: [3, 4, 5],
        pain: [{ date: "2026-11-24", area: "knee", intensity: 4 }, { date: "2026-11-24", area: "knee", intensity: 6 }, { date: "2026-11-26", area: "shin", intensity: 3 }],
      }),
    );
    expect(s.sleep).toMatchObject({ avgMin: 423, nights: 4, inBand: { met: 2, of: 4 }, targetMinMin: 420 });
    expect(s.sleep.bedtimeSdMin).not.toBeNull();
    expect(s.recovery).toEqual({ avg: 4, days: 3 });
    expect(s.pain).toEqual({ days: 2, maxIntensity: 6, area: "knee" });
  });

  it("gates the weight trend on 14 days of readings", () => {
    const dates = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2026, 10, 2 + i)).toISOString().slice(0, 10));
    const full = dates.map((date, i) => ({ date, value: 82 - i * 0.1 }));
    const s = computePeriodStats(inputs({ weightSeries: full }));
    expect(s.weight.trend).toBe("down");
    expect(s.weight.avgKg).not.toBeNull();
    const thin = computePeriodStats(inputs({ weightSeries: full.slice(-9) }));
    expect(thin.weight.trend).toBe("not enough data");
  });

  it("uses the target that applied on each date", () => {
    const s = computePeriodStats(
      inputs({
        days: week.map((d) => day(d, { proteinG: 125 })),
        targetsOn: (d) => ({ ...targets, proteinMinG: d < "2026-11-26" ? 120 : 130 }),
      }),
    );
    expect(s.protein.inBand).toEqual({ met: 3, of: 7 });
  });
});

describe("periods", () => {
  it("titles", () => {
    expect(weekTitle("2026-11-23")).toBe("Week 48 · 23 Nov – 29 Nov");
    expect(monthTitle("2026-11")).toBe("November 2026");
  });
  it("lists recent weeks and months newest first", () => {
    expect(recentWeeks("2026-11-30", 3)).toEqual(["2026-11-30", "2026-11-23", "2026-11-16"]);
    expect(recentMonths("2026-01-15", 3)).toEqual(["2026-01", "2025-12", "2025-11"]);
  });
  it("cuts the comparison period to the elapsed days", () => {
    expect(comparisonPeriod("week", "2026-11-30", 3)).toEqual({ from: "2026-11-23", to: "2026-11-25" });
    expect(comparisonPeriod("month", "2026-12", 10)).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(comparisonPeriod("month", "2026-03", 31)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("validates report keys", () => {
    expect(weeklyReportSchema.safeParse({ weekStart: "2026-11-23" }).success).toBe(true);
    expect(weeklyReportSchema.safeParse({ weekStart: "2026-11-24" }).success).toBe(false);
    expect(monthlyReportSchema.safeParse({ month: "2026-13" }).success).toBe(false);
    expect(monthlyReportSchema.safeParse({ month: "2026-11" }).success).toBe(true);
  });
});
