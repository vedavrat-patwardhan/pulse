import { describe, expect, it } from "vitest";
import {
  fmtMetric,
  fmtSigned,
  NO_TREND_LINE,
  rangeBounds,
  rollingLine,
  seriesSummary,
  sourceLabel,
  sourceOptionsFor,
  toChartPoints,
  toInstantIso,
  toLocalParts,
  trendLine,
} from "@/components/pulse/body/body-model";

describe("body-model", () => {
  it("formats signed deltas with a real minus and a plain zero", () => {
    expect(fmtSigned(-0.6)).toBe("−0.6");
    expect(fmtSigned(1.25)).toBe("+1.3");
    expect(fmtSigned(0.01)).toBe("0.0");
  });

  it("formats metric values by type", () => {
    expect(fmtMetric("weight", 78, "kg")).toBe("78.0 kg");
    expect(fmtMetric("body_fat_pct", 29.24, "%")).toBe("29.2%");
    expect(fmtMetric("bmr", 1650.4, "kcal")).toBe("1650 kcal/day");
  });

  it("only words a trend when the backend has enough data", () => {
    expect(trendLine({ status: "not_enough_data", spanDays: 3 }, "weight", "kg")).toBe(NO_TREND_LINE);
    expect(trendLine({ status: "ok", direction: "down", change: -0.4 }, "weight", "kg")).toContain("lower");
    expect(trendLine({ status: "ok", direction: "steady", change: 0 }, "weight", "kg")).toContain("Steady");
  });

  it("says why the 7-day average is missing", () => {
    expect(rollingLine(null, "weight", "kg")).toBe("Needs 4 entries in a week");
    expect(rollingLine(78.3, "weight", "kg")).toBe("78.3 kg");
  });

  it("builds range bounds ending today", () => {
    expect(rangeBounds("30d", "2026-11-30")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("labels sources, including device-specific ones", () => {
    expect(sourceLabel("manual")).toBe("Manual");
    expect(sourceLabel("smart_scale:Model X")).toBe("Smart scale (Model X)");
    expect(sourceOptionsFor("smart_scale:Model X").at(-1)?.value).toBe("smart_scale:Model X");
    expect(sourceOptionsFor("manual")).toHaveLength(4);
  });

  it("round-trips a local date and time through an instant", () => {
    const iso = toInstantIso("2026-11-30", "07:15", "Asia/Kolkata");
    expect(iso).toBe("2026-11-30T01:45:00.000Z");
    expect(toLocalParts(iso, "Asia/Kolkata")).toEqual({ date: "2026-11-30", time: "07:15" });
  });

  it("summarises a series honestly, including an empty one", () => {
    const pts = toChartPoints([
      { id: "a", at: "2026-11-01T02:00:00.000Z", value: 79, source: "manual", notes: null, version: 1, rolling7: null },
      { id: "b", at: "2026-11-20T02:00:00.000Z", value: 78, source: "manual", notes: null, version: 1, rolling7: null },
    ]);
    const fmt = (v: number) => `${v} kg`;
    const s = seriesSummary({ label: "Weight", points: pts, from: "2026-11-01", to: "2026-11-30", tz: "Asia/Kolkata", format: fmt });
    expect(s).toContain("2 entries on 2 days");
    expect(s).toContain("Latest 78 kg; range 78 kg to 79 kg");
    expect(seriesSummary({ label: "Weight", points: [], from: "2026-11-01", to: "2026-11-30", tz: "UTC", format: fmt })).toMatch(/^No weight entries/);
  });
});
