import { describe, expect, it } from "vitest";
import { checkInAverage, recoveryScore, recoveryTrend } from "@/modules/recovery/domain/checkin";

describe("check-in average", () => {
  it("averages only the answered scales", () => {
    expect(checkInAverage({ energy: 4, mood: 2, stress: null })).toBe(3);
    expect(checkInAverage({ energy: 5, mood: 4, motivation: 4 })).toBe(4.3);
  });
  it("is null when nothing was answered", () => {
    expect(checkInAverage({})).toBeNull();
    expect(checkInAverage({ energy: null, mood: null })).toBeNull();
  });
  it("recovery score flips stress, soreness and fatigue", () => {
    expect(recoveryScore({ energy: 5, stress: 1 })).toBe(5);
    expect(recoveryScore({ energy: 1, soreness: 5, fatigue: 5 })).toBe(1);
    expect(recoveryScore({})).toBeNull();
  });
});

describe("recovery trend", () => {
  const days = (values: Array<number | null>) => values.map((value, i) => ({ date: `2026-11-${String(i + 1).padStart(2, "0")}`, value }));
  it("is not enough data with fewer than 4 points in the window", () => {
    expect(recoveryTrend(days([3, null, 4, null, null, 5, null]))).toEqual({ status: "not_enough_data", points: 3 });
    expect(recoveryTrend([])).toEqual({ status: "not_enough_data", points: 0 });
  });
  it("averages the last 7 days once 4 points exist", () => {
    const t = recoveryTrend(days([3, 4, null, 5, 4, null, null]));
    expect(t.status).toBe("ok");
    if (t.status === "ok") {
      expect(t.average).toBe(4);
      expect(t.series.slice(0, 4)).toEqual([null, null, null, null]);
      expect(t.series[4]).toBe(4);
    }
  });
  it("old points fall out of the 7-day window", () => {
    const t = recoveryTrend(days([5, 5, 5, 5, null, null, null, null, null, null, null]));
    expect(t.status).toBe("not_enough_data");
  });
});
