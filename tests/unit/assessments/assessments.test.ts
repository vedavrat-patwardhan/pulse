import { describe, expect, it } from "vitest";
import { compareResults } from "@/modules/assessments/domain/compare";
import { buildCheckpoints, checkpointLabel, checkpointStatus } from "@/modules/assessments/domain/schedule";
import { ASSESSMENT_TESTS, TEST_DEFINITIONS, isPlausibleResult } from "@/modules/assessments/domain/tests";
import { recordAssessmentSchema } from "@/modules/assessments/schemas";

describe("schedule", () => {
  it("builds checkpoints at weeks 0, 4, 8, 12, 16 due startDate + 7 x week days", () => {
    expect(buildCheckpoints("2026-11-02", 16)).toEqual([
      { weekNumber: 0, dueDate: "2026-11-02" },
      { weekNumber: 4, dueDate: "2026-11-30" },
      { weekNumber: 8, dueDate: "2026-12-28" },
      { weekNumber: 12, dueDate: "2027-01-25" },
      { weekNumber: 16, dueDate: "2027-02-22" },
    ]);
  });
  it("only includes checkpoints within the plan length", () => {
    expect(buildCheckpoints("2026-11-02", 10).map((c) => c.weekNumber)).toEqual([0, 4, 8]);
  });
  it("statuses: done, upcoming, due (opens 3 days early), overdue (6 days after)", () => {
    expect(checkpointStatus("2026-11-30", true, "2027-03-01")).toBe("done");
    expect(checkpointStatus("2026-11-30", false, "2026-11-20")).toBe("upcoming");
    expect(checkpointStatus("2026-11-30", false, "2026-11-27")).toBe("due");
    expect(checkpointStatus("2026-11-30", false, "2026-12-06")).toBe("due");
    expect(checkpointStatus("2026-11-30", false, "2026-12-07")).toBe("overdue");
    expect(checkpointLabel(0)).toBe("Baseline");
    expect(checkpointLabel(8)).toBe("Week 8");
  });
});

describe("compareResults", () => {
  const a = (id: string, date: string, weekNumber: number | null, results: Array<[string, number]>) => ({
    id,
    date,
    weekNumber,
    results: results.map(([test, value]) => ({ test, value, unit: TEST_DEFINITIONS[test as keyof typeof TEST_DEFINITIONS]?.unit ?? "" })),
  });
  const list = [
    a("w4", "2026-12-01", 4, [["six_min_walk_m", 560], ["plank_sec", 55]]),
    a("w0", "2026-11-02", 0, [["six_min_walk_m", 520], ["plank_sec", 40], ["incline_pushups", 8]]),
    a("w8", "2026-12-29", 8, [["six_min_walk_m", 590]]),
  ];
  it("gives baseline, latest, change and an oldest-first series per test", () => {
    const walk = compareResults(list).find((t) => t.test === "six_min_walk_m");
    expect(walk?.baseline?.value).toBe(520);
    expect(walk?.latest?.value).toBe(590);
    expect(walk?.change).toBe(70);
    expect(walk?.changePct).toBe(13.5);
    expect(walk?.series.map((p) => p.label)).toEqual(["Baseline", "Week 4", "Week 8"]);
  });
  it("has no change with a single result, and omits tests with none", () => {
    const res = compareResults(list);
    const push = res.find((t) => t.test === "incline_pushups");
    expect(push?.change).toBeNull();
    expect(res.some((t) => t.test === "sit_to_stand_30s")).toBe(false);
  });
  it("uses the date as the label for a standalone assessment", () => {
    const [t] = compareResults([a("x", "2026-11-02", null, [["plank_sec", 30]])]);
    expect(t?.series[0]?.label).toBe("2026-11-02");
  });
});

describe("tests and validation", () => {
  it("every test has instructions and safety notes, and no max-effort wording", () => {
    for (const id of ASSESSMENT_TESTS) {
      const d = TEST_DEFINITIONS[id];
      expect(d.instructions.length).toBeGreaterThan(1);
      expect(d.safety.some((s) => /pain|dizz/i.test(s))).toBe(true);
      expect(d.instructions.join(" ")).not.toMatch(/maximum|all-out|1RM|until failure/i);
    }
  });
  it("checks plausible ranges", () => {
    expect(isPlausibleResult("six_min_walk_m", 520)).toBe(true);
    expect(isPlausibleResult("six_min_walk_m", 5000)).toBe(false);
    expect(isPlausibleResult("sit_to_stand_30s", 0)).toBe(true);
  });
  const base = {
    id: "0190f5a0-0000-7000-8000-000000000001",
    performedAt: "2026-11-02T07:00:00Z",
    conditions: { timeOfDay: "morning" },
    results: [{ test: "plank_sec", value: 45, unit: "sec" }],
  };
  it("accepts a valid record", () => {
    expect(recordAssessmentSchema.safeParse(base).success).toBe(true);
  });
  it("rejects wrong units, implausible values, duplicates and empty results", () => {
    expect(recordAssessmentSchema.safeParse({ ...base, results: [{ test: "plank_sec", value: 45, unit: "min" }] }).success).toBe(false);
    expect(recordAssessmentSchema.safeParse({ ...base, results: [{ test: "plank_sec", value: 9000, unit: "sec" }] }).success).toBe(false);
    expect(recordAssessmentSchema.safeParse({ ...base, results: [] }).success).toBe(false);
    const dup = { test: "plank_sec", value: 45, unit: "sec" };
    expect(recordAssessmentSchema.safeParse({ ...base, results: [dup, dup] }).success).toBe(false);
  });
});
