import { describe, expect, it } from "vitest";
import {
  dateRange, daysBetween, isMonday, isoWeekLabel, isoWeekNumber, isoWeekStart, monthBounds, previousPeriod, shiftMonth, weekStartsBetween,
} from "@/modules/analytics/domain/dates";
import { dataCount, fillDays, mean, periodComparison, rollingSeries, slice, type DayValue } from "@/modules/analytics/domain/series";
import { weeklyBuckets } from "@/modules/analytics/domain/buckets";

const run = (from: string, values: Array<number | null>): DayValue[] =>
  values.map((value, i) => ({ date: dateRange(from, "2030-01-01")[i] as string, value }));

describe("dates", () => {
  it("counts inclusive days and lists them", () => {
    expect(daysBetween("2026-11-01", "2026-11-07")).toBe(7);
    expect(daysBetween("2026-11-07", "2026-11-01")).toBe(0);
    expect(dateRange("2026-02-27", "2026-03-02")).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  });
  it("previous period has equal length and ends the day before", () => {
    expect(previousPeriod("2026-11-08", "2026-11-14")).toEqual({ from: "2026-11-01", to: "2026-11-07", days: 7 });
  });
  it("ISO weeks start on Monday", () => {
    expect(isoWeekStart("2026-11-29")).toBe("2026-11-23"); // Sunday
    expect(isoWeekStart("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(isMonday("2026-11-30")).toBe(true);
    expect(isMonday("2026-12-01")).toBe(false);
  });
  it("numbers ISO weeks across the year boundary", () => {
    expect(isoWeekNumber("2026-11-23")).toEqual({ year: 2026, week: 48 });
    expect(isoWeekNumber("2024-12-30")).toEqual({ year: 2025, week: 1 });
    expect(isoWeekNumber("2020-12-28")).toEqual({ year: 2020, week: 53 });
    expect(isoWeekLabel("2026-11-23")).toBe("W48");
  });
  it("lists the weeks overlapping a range", () => {
    expect(weekStartsBetween("2026-11-25", "2026-12-08")).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
    expect(weekStartsBetween("2026-12-08", "2026-11-25")).toEqual([]);
  });
  it("month bounds and shifting", () => {
    expect(monthBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthBounds("2028-02").to).toBe("2028-02-29");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-11", 2)).toBe("2027-01");
  });
});

describe("rolling averages", () => {
  it("needs the minimum number of points in the window", () => {
    const s = run("2026-11-01", [70, null, 72, null, null, null, null]);
    expect(rollingSeries(s)).toEqual([null, null, null, null, null, null, null]);
    const s2 = run("2026-11-01", [70, 71, 72, 73, null, null, null]);
    expect(rollingSeries(s2)[3]).toBe(71.5);
    expect(rollingSeries(s2)[6]).toBe(71.5);
  });
  it("drops days that fall out of the window", () => {
    const s = run("2026-11-01", [70, 71, 72, 73, 74, 75, 76, 77]);
    expect(rollingSeries(s)[7]).toBe(74); // days 2..8: 71..77
  });
  it("never counts a missing day as zero", () => {
    expect(mean([null, 4, null, 6])).toEqual({ avg: 5, n: 2 });
    expect(mean([null])).toEqual({ avg: null, n: 0 });
    expect(dataCount(run("2026-11-01", [1, null, 3]))).toEqual({ n: 2, N: 3 });
  });
});

describe("period comparison", () => {
  const series = fillDays(new Map([["2026-11-01", 10], ["2026-11-02", 20], ["2026-11-08", 30]]), "2026-11-01", "2026-11-14");
  it("compares with the previous equal-length period and reports data counts", () => {
    const c = periodComparison(series, "2026-11-08", "2026-11-14");
    expect(c.current).toMatchObject({ avg: 30, n: 1, days: 7, sum: 30 });
    expect(c.previous).toMatchObject({ avg: 15, n: 2, days: 7, sum: 30 });
    expect(c.change).toBe(15);
    expect(c.changePct).toBe(100);
  });
  it("has no change when one side has no data", () => {
    const c = periodComparison(series, "2026-11-15", "2026-11-21");
    expect(c.current.avg).toBeNull();
    expect(c.change).toBeNull();
    expect(c.changePct).toBeNull();
  });
  it("slice keeps only the range", () => {
    expect(slice(series, "2026-11-08", "2026-11-09")).toHaveLength(2);
  });
});

describe("weekly buckets", () => {
  const s = fillDays(new Map([["2026-11-23", 100], ["2026-11-25", 50], ["2026-12-02", 30]]), "2026-11-23", "2026-12-06");
  it("sums per ISO week and leaves empty weeks null", () => {
    const b = weeklyBuckets(s, "2026-11-23", "2026-12-13", "sum");
    expect(b.map((x) => [x.weekStart, x.value, x.n, x.N])).toEqual([
      ["2026-11-23", 150, 2, 7],
      ["2026-11-30", 30, 1, 7],
      ["2026-12-07", null, 0, 7],
    ]);
  });
  it("averages and counts only in-range days of partial weeks", () => {
    const b = weeklyBuckets(s, "2026-11-25", "2026-12-02", "avg");
    expect(b[0]).toMatchObject({ weekStart: "2026-11-23", value: 50, n: 1, N: 5 });
    expect(b[1]).toMatchObject({ weekStart: "2026-11-30", value: 30, N: 3 });
  });
});
