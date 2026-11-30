import { describe, expect, it } from "vitest";
import { averageSteps, daysAtTarget, preferredSteps } from "@/modules/steps/domain/steps";

describe("preferred source", () => {
  it("manual when it is the only source", () => {
    expect(preferredSteps([{ source: "manual", steps: 5000 }])).toEqual({ source: "manual", steps: 5000 });
  });
  it("a device source beats manual, even when manual is higher", () => {
    expect(preferredSteps([{ source: "manual", steps: 9000 }, { source: "device:watch", steps: 7000 }])).toEqual({ source: "device:watch", steps: 7000 });
  });
  it("highest device wins among devices; empty is null", () => {
    expect(preferredSteps([{ source: "device:a", steps: 100 }, { source: "import", steps: 300 }])?.source).toBe("import");
    expect(preferredSteps([])).toBeNull();
  });
});

describe("weekly average", () => {
  it("ignores missing days instead of counting zero", () => {
    expect(averageSteps([{ steps: 6000 }, { steps: null }, { steps: 8000 }, { steps: null }])).toEqual({ avg: 7000, count: 2 });
    expect(averageSteps([{ steps: null }])).toEqual({ avg: null, count: 0 });
  });
  it("a logged zero is data", () => {
    expect(averageSteps([{ steps: 0 }, { steps: 1000 }])).toEqual({ avg: 500, count: 2 });
  });
  it("counts days at target", () => {
    expect(daysAtTarget([{ steps: 9000 }, { steps: 12000 }, { steps: null }], 10000)).toBe(1);
    expect(daysAtTarget([{ steps: 9000 }], null)).toBeNull();
  });
});
