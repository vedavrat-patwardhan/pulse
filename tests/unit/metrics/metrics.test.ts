import { describe, expect, it } from "vitest";
import {
  isEstimateSource, isUnitValidFor, rollingAverage, summarizeMetric, toCanonical, trendLabel, valueDaysAgo,
} from "@/modules/metrics/domain/metrics";
import { cmToIn, fromCm, fromKg, inToCm, kgToLb, lbToKg, toCm, toKg } from "@/modules/metrics/domain/units";

const NOW = new Date("2026-11-30T08:00:00Z");
const day = (d: number, value: number) => ({ at: new Date(NOW.getTime() - d * 86_400_000), value });

describe("unit conversion", () => {
  it("kg <-> lb", () => {
    expect(kgToLb(80)).toBeCloseTo(176.37, 2);
    expect(lbToKg(176.37)).toBeCloseTo(80, 1);
    expect(toKg(176.37, "lb")).toBeCloseTo(80, 1);
    expect(toKg(80, "kg")).toBe(80);
    expect(fromKg(80, "lb")).toBeCloseTo(176.37, 2);
  });
  it("cm <-> in", () => {
    expect(inToCm(38)).toBeCloseTo(96.52, 2);
    expect(cmToIn(96.52)).toBeCloseTo(38, 2);
    expect(toCm(10, "in")).toBe(25.4);
    expect(fromCm(25.4, "in")).toBe(10);
  });
  it("canonicalises metric entries", () => {
    expect(toCanonical("weight", 176, "lb")).toEqual({ value: 79.83, unit: "kg" });
    expect(toCanonical("resting_hr", 56, "bpm")).toEqual({ value: 56, unit: "bpm" });
    expect(isUnitValidFor("weight", "lb")).toBe(true);
    expect(isUnitValidFor("resting_hr", "lb")).toBe(false);
  });
  it("tags device-derived composition as an estimate", () => {
    expect(isEstimateSource("body_fat_pct", "smart_scale:x")).toBe(true);
    expect(isEstimateSource("body_fat_pct", "manual")).toBe(false);
    expect(isEstimateSource("weight", "smart_scale:x")).toBe(false);
    expect(isEstimateSource("vo2max", "device:watch")).toBe(true);
  });
});

describe("rolling average", () => {
  it("needs at least 4 points in the 7-day window", () => {
    expect(rollingAverage([day(0, 80), day(1, 80), day(2, 80)], NOW)).toBeNull();
    expect(rollingAverage([day(0, 80), day(1, 81), day(2, 79), day(3, 80)], NOW)).toBe(80);
  });
  it("ignores points outside the window", () => {
    expect(rollingAverage([day(0, 80), day(1, 80), day(2, 80), day(3, 80), day(20, 100)], NOW)).toBe(80);
  });
});

describe("deltas", () => {
  const pts = [day(60, 82), day(31, 81), day(10, 80.5), day(0, 80)];
  it("vs N days ago uses the latest entry at least N days old", () => {
    expect(valueDaysAgo(pts, NOW, 30)?.value).toBe(81);
    expect(valueDaysAgo([day(3, 80)], NOW, 30)).toBeNull();
  });
  it("summarises latest, baseline and 30-day change", () => {
    const s = summarizeMetric(pts);
    expect(s.latest?.value).toBe(80);
    expect(s.sinceBaseline).toEqual({ from: 82, to: 80, change: -2 });
    expect(s.vsDaysAgo?.change).toBe(-1);
    expect(s.rolling).toBeNull();
    expect(s.count).toBe(4);
  });
  it("a single entry has no deltas", () => {
    const s = summarizeMetric([day(0, 80)]);
    expect(s.sinceBaseline).toBeNull();
    expect(s.vsDaysAgo).toBeNull();
    expect(summarizeMetric([]).latest).toBeNull();
  });
});

describe("trend label", () => {
  it("never labels a trend from under 14 days of data", () => {
    const pts = Array.from({ length: 10 }, (_, i) => day(i, 80 + i));
    expect(trendLabel(pts, NOW)).toEqual({ status: "not_enough_data", spanDays: 9 });
    expect(trendLabel([], NOW).status).toBe("not_enough_data");
  });
  it("labels direction with 14+ days and enough points in both weeks", () => {
    const down = [day(15, 82), day(12, 82), day(9, 81.5), day(6, 80.5), day(3, 80), day(0, 79.5)];
    const t = trendLabel(down, NOW);
    expect(t.status).toBe("ok");
    if (t.status === "ok") expect(t.direction).toBe("down");
    const steady = [day(15, 80), day(12, 80.1), day(9, 80), day(6, 80), day(3, 80.1), day(0, 80)];
    const s = trendLabel(steady, NOW);
    if (s.status === "ok") expect(s.direction).toBe("steady");
    else throw new Error("expected ok");
  });
  it("is not enough data when a week is thin", () => {
    expect(trendLabel([day(15, 82), day(0, 80)], NOW).status).toBe("not_enough_data");
  });
});

describe("photo storage path ownership", () => {
  it("accepts only the exact server-built path for the user and row", async () => {
    const { isOwnPhotoPath, buildPhotoPath } = await import("@/modules/metrics/domain/photo-path");
    const u = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    const id = "33333333-3333-4333-8333-333333333333";
    expect(isOwnPhotoPath(u, id, buildPhotoPath(u, id, "png"))).toBe(true);
    expect(isOwnPhotoPath(u, id, `photos/${other}/${id}.png`)).toBe(false);
    expect(isOwnPhotoPath(u, id, `photos/${u}/../${other}/${id}.png`)).toBe(false);
    expect(isOwnPhotoPath(u, id, `photos/${u}/${id}.gif`)).toBe(false);
    expect(isOwnPhotoPath(u, id, `photos/${u}/other.png`)).toBe(false);
  });
});
