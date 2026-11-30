import { describe, expect, it } from "vitest";
import { adherence, heatmapData } from "@/modules/analytics/domain/adherence";
import { hitRate } from "@/modules/analytics/domain/bands";
import { periodSentence } from "@/modules/analytics/domain/sentence";
import { maskDates } from "@/modules/analytics/domain/series";
import { trendLabel } from "@/modules/analytics/domain/trend";
import { EMPTY_TARGETS } from "@/modules/analytics/domain/targets";
import { summarizeDay } from "@/modules/day/domain/summary";
import { evaluateUser } from "@/modules/notifications/application/evaluate";
import type { RuleForDue } from "@/modules/notifications/domain/types";
import { computePeriodStats, type DayFacts, type PeriodInputs } from "@/modules/reports/domain/compute";
import { buildStatements } from "@/modules/reports/domain/rules";

const vac = new Set(["2026-11-25", "2026-11-26", "2026-11-27"]);

describe("adherence and heatmap", () => {
  const days = [
    { date: "2026-11-23", planned: 4, completed: 4 },
    { date: "2026-11-24", planned: 4, completed: 2 },
    { date: "2026-11-25", planned: 4, completed: 0 },
    { date: "2026-11-26", planned: 4, completed: 0 },
  ];
  it("counts vacation days as neither done nor missed", () => {
    expect(adherence(days, "2026-12-01").pct).toBe(Math.round((6 / 16) * 100));
    const a = adherence(days, "2026-12-01", vac);
    expect(a).toMatchObject({ planned: 8, completed: 6, pct: 75, daysCounted: 2 });
  });
  it("leaves vacation days out of the heatmap", () => {
    expect(heatmapData(days, "2026-12-01", vac).map((p) => p.date)).toEqual(["2026-11-23", "2026-11-24"]);
  });
});

describe("hit rates and trend gating", () => {
  const band = () => ({ min: 130, max: 145 });
  const series = [
    { date: "2026-11-24", value: 135 },
    { date: "2026-11-25", value: 100 },
    { date: "2026-11-26", value: 140 },
    { date: "2026-11-28", value: 90 },
  ];
  it("does not count vacation days in the denominator", () => {
    expect(hitRate(series, band)).toMatchObject({ hit: 2, of: 4 });
    expect(hitRate(series, band, vac)).toMatchObject({ hit: 1, of: 2, below: 1 });
  });
  it("needs 14 non-vacation days with data before claiming a trend", () => {
    const dates = Array.from({ length: 14 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`);
    const full = dates.map((date, i) => ({ date, value: 100 + i * 10 }));
    expect(trendLabel(full, 5)).toBe("up");
    const onVacation = new Set(dates.slice(0, 3));
    expect(trendLabel(maskDates(full, onVacation), 5)).toBe("not enough data");
  });
});

describe("period sentence", () => {
  it("states the vacation days separately", () => {
    expect(periodSentence({ completed: 3, planned: 4, gymSessions: 0, runSessions: 0, proteinAvgG: null, vacationDays: 3 })).toBe(
      "3 of 4 planned activities · 3 vacation days",
    );
    expect(periodSentence({ completed: 0, planned: 0, gymSessions: 0, runSessions: 0, proteinAvgG: null, vacationDays: 0 })).toBe("Nothing logged in this period yet.");
  });
});

describe("day summary on vacation", () => {
  const acts = [
    { category: "custom" as const, status: "completed" as const, plannedStartMinute: 60, plannedEndMinute: 120, isOptional: false },
    { category: "custom" as const, status: "upcoming" as const, plannedStartMinute: 130, plannedEndMinute: 180, isOptional: false },
    { category: "custom" as const, status: "upcoming" as const, plannedStartMinute: 600, plannedEndMinute: 660, isOptional: false },
  ];
  it("keeps upcoming activities but drops the completion %, next and overdue", () => {
    const normal = summarizeDay(acts, 300);
    expect(normal.completionPct).toBe(33);
    expect(normal.overdue).toHaveLength(1);
    const s = summarizeDay(acts, 300, { onVacation: true });
    expect(s).toMatchObject({ total: 3, completed: 1, completionPct: null, next: null, overdue: [] });
  });
});

describe("reminder suppression", () => {
  const rule: RuleForDue = {
    id: "r1",
    kind: "movement",
    enabled: true,
    respectQuietHours: false,
    snoozedUntil: null,
    lastSentAt: null,
    schedule: { type: "fixed", minute: 340 },
  };
  const input = { rules: [rule], nowUtc: new Date("2026-12-01T00:10:00Z"), tz: "Asia/Kolkata", quietHours: null, todaysActivities: [] };
  it("is silent on a vacation day and unchanged otherwise", () => {
    expect(evaluateUser(input)).not.toBeNull();
    expect(evaluateUser({ ...input, onVacation: false })).not.toBeNull();
    expect(evaluateUser({ ...input, onVacation: true })).toBeNull();
  });
});

describe("report stats with vacation days", () => {
  const targets = { ...EMPTY_TARGETS, proteinMinG: 130, proteinMaxG: 145 };
  const week = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
  const day = (date: string, over: Partial<DayFacts> = {}): DayFacts => ({
    date, plannedCount: 4, completedCount: 4, skippedCount: 0, proteinG: 135, kcal: null, waterMl: null, sleepMin: null, steps: null, ...over,
  });
  const inputs = (over: Partial<PeriodInputs> = {}): PeriodInputs => ({
    from: "2026-11-23", to: "2026-11-29", today: "2026-12-05",
    days: week.map((d) => (vac.has(d) ? day(d, { completedCount: 0, proteinG: 60 }) : day(d))),
    weightSeries: [], sessions: [], runs: [], sets: [], workouts: [], nights: [], recoveryScores: [], pain: [], targetsOn: () => targets,
    ...over,
  });

  it("excludes vacation days from adherence and target rates, and counts them", () => {
    const without = computePeriodStats(inputs());
    expect(without.vacationDays).toBe(0);
    expect(without.adherence).toMatchObject({ planned: 28, completed: 16 });
    expect(without.protein.inBand).toEqual({ met: 4, of: 7 });

    const s = computePeriodStats(inputs({ vacationDates: vac }));
    expect(s.vacationDays).toBe(3);
    expect(s.adherence).toMatchObject({ planned: 16, completed: 16, pct: 100, daysCounted: 4 });
    expect(s.protein.inBand).toEqual({ met: 4, of: 4 });
    // Logged data still counts towards averages.
    expect(s.protein.days).toBe(7);
  });

  it("says so in the report, once", () => {
    const stats = computePeriodStats(inputs({ vacationDates: vac }));
    const statements = buildStatements(stats, null, "week");
    expect(statements.overview.map((x) => x.text)).toContain("You were on vacation for 3 days; they're not counted.");
    const one = buildStatements({ ...stats, vacationDays: 1 }, null, "week");
    expect(one.overview[0]?.text).toBe("You were on vacation for 1 day; it's not counted.");
    expect(buildStatements({ ...stats, vacationDays: 0 }, null, "week").overview.some((x) => x.id === "vacation")).toBe(false);
  });
});
