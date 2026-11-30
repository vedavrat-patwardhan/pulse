import { describe, expect, it } from "vitest";
import { adherence, heatmapData } from "@/modules/analytics/domain/adherence";
import { atLeast, bandPosition, hitRate, kcalBand } from "@/modules/analytics/domain/bands";
import { fillDays } from "@/modules/analytics/domain/series";
import { periodSentence } from "@/modules/analytics/domain/sentence";
import { targetsTimeline, EMPTY_TARGETS } from "@/modules/analytics/domain/targets";
import { trendLabel } from "@/modules/analytics/domain/trend";

/** `n` consecutive days from 2026-11-01 with values from `f` (null = no data). */
const days = (n: number, f: (i: number) => number | null) =>
  fillDays(new Map(Array.from({ length: n }, (_, i) => [`2026-11-${String(i + 1).padStart(2, "0")}`, f(i)])), "2026-11-01", `2026-11-${String(n).padStart(2, "0")}`);

describe("trendLabel", () => {
  it("needs 14 days with data", () => {
    expect(trendLabel(days(13, (i) => 80 - i), "weight")).toBe("not enough data");
    expect(trendLabel(days(20, (i) => (i % 2 ? null : 80)), "weight")).toBe("not enough data"); // only 10 days
  });
  it("calls a sustained fall down and a rise up", () => {
    expect(trendLabel(days(21, (i) => 85 - i * 0.2), "weight")).toBe("down"); // 7-day avg moves 1.4 kg
    expect(trendLabel(days(21, (i) => 70 + i * 0.2), "weight")).toBe("up");
  });
  it("says steady when the 7-day average moves less than the metric's threshold", () => {
    expect(trendLabel(days(21, (i) => 80 + (i % 2) * 0.1), "weight")).toBe("steady");
    expect(trendLabel(days(21, () => 8000), "steps")).toBe("steady");
  });
  it("uses a metric-specific threshold", () => {
    const s = days(21, (i) => 7000 + i * 20); // avg moves 140 steps a week
    expect(trendLabel(s, "steps")).toBe("steady"); // threshold 500
    expect(trendLabel(s, 100)).toBe("up");
  });
  it("needs a 7-day average both now and a week ago", () => {
    // 14 days of data, but only 3 in the final week: the latest 7-day average is thin.
    const s = days(21, (i) => (i < 14 || i === 14 || i === 15 ? 80 : null));
    expect(trendLabel(s, "weight")).toBe("not enough data");
  });
});

describe("adherence", () => {
  const plan = [
    { date: "2026-11-24", planned: 10, completed: 8, skipped: 1 },
    { date: "2026-11-25", planned: 0, completed: 0, skipped: 0 }, // no plan: not scored
    { date: "2026-11-26", planned: 12, completed: 10, skipped: 0 },
    { date: "2026-11-27", planned: 5, completed: 5, skipped: 0 }, // today: excluded
    { date: "2026-11-28", planned: null, completed: null }, // never computed
  ];
  it("counts completed over planned, skipping empty days and today", () => {
    expect(adherence(plan, "2026-11-27")).toEqual({ planned: 22, completed: 18, skipped: 1, pct: 82, daysCounted: 2 });
  });
  it("is null when nothing is countable (not 0%)", () => {
    expect(adherence([{ date: "2026-11-01", planned: 0, completed: 0 }], "2026-11-02").pct).toBeNull();
    expect(adherence([], "2026-11-02").pct).toBeNull();
  });
  it("builds heatmap points only for countable past days", () => {
    expect(heatmapData(plan, "2026-11-27")).toEqual([
      { date: "2026-11-24", value: 80 },
      { date: "2026-11-26", value: 83 },
    ]);
  });
});

describe("bands and hit rate", () => {
  it("positions a value against a band", () => {
    expect(bandPosition(120, { min: 130, max: 145 })).toBe("below");
    expect(bandPosition(135, { min: 130, max: 145 })).toBe("within");
    expect(bandPosition(150, { min: 130, max: 145 })).toBe("above");
    expect(bandPosition(5000, atLeast(8000))).toBe("below");
    expect(bandPosition(null, { min: 1, max: 2 })).toBeNull();
    expect(bandPosition(5, null)).toBeNull();
  });
  it("counts hits over days with data, ignoring missing days", () => {
    const protein = [{ date: "2026-11-01", value: 135 }, { date: "2026-11-02", value: 100 }, { date: "2026-11-03", value: null }, { date: "2026-11-04", value: 150 }, { date: "2026-11-05", value: 140 }];
    expect(hitRate(protein, () => ({ min: 130, max: 145 }))).toEqual({ hit: 2, below: 1, above: 1, of: 4, noTarget: 0 });
  });
  it("reports days with data but no target separately", () => {
    expect(hitRate([{ date: "2026-11-01", value: 5 }], () => null)).toEqual({ hit: 0, below: 0, above: 0, of: 0, noTarget: 1 });
  });
  it("kcal band is within 10% of target", () => {
    expect(kcalBand(2000)).toEqual({ min: 1800, max: 2200 });
    expect(kcalBand(null)).toBeNull();
  });
});

describe("targets timeline", () => {
  const current = { ...EMPTY_TARGETS, proteinMinG: 140 };
  it("uses the latest snapshot at or before the date", () => {
    const on = targetsTimeline(
      [{ effectiveFrom: "2026-11-10", snapshot: { proteinMinG: 130 } }, { effectiveFrom: "2026-11-20", snapshot: { proteinMinG: 140 } }],
      current,
    );
    expect(on("2026-11-15").proteinMinG).toBe(130);
    expect(on("2026-11-25").proteinMinG).toBe(140);
    expect(on("2026-11-01").proteinMinG).toBe(130); // before the first row: the earliest known
    expect(on("2026-11-25").kcalTarget).toBeNull();
  });
  it("falls back to the current settings with no history", () => {
    expect(targetsTimeline([], current)("2026-11-01").proteinMinG).toBe(140);
  });
});

describe("periodSentence", () => {
  it("joins what there is", () => {
    expect(periodSentence({ completed: 18, planned: 22, gymSessions: 3, runSessions: 2, proteinAvgG: 128.4 })).toBe(
      "18 of 22 planned activities · 3 gym · 2 runs · protein avg 128 g",
    );
    expect(periodSentence({ completed: 0, planned: 0, gymSessions: 0, runSessions: 1, proteinAvgG: null })).toBe("1 run");
  });
  it("says so when there is nothing", () => {
    expect(periodSentence({ completed: 0, planned: 0, gymSessions: 0, runSessions: 0, proteinAvgG: null })).toBe("Nothing logged in this period yet.");
  });
});
