import { describe, expect, it } from "vitest";
import { summarizeDay, type SummaryActivity } from "@/modules/day/domain/summary";

let n = 0;
const a = (start: number, end: number, over: Partial<SummaryActivity> = {}) => ({
  id: `a${++n}`,
  category: "custom" as const,
  status: "upcoming" as const,
  plannedStartMinute: start,
  plannedEndMinute: end,
  isOptional: false,
  ...over,
});

describe("summarizeDay", () => {
  it("counts statuses and the completion percentage", () => {
    const acts = [
      a(0, 10, { status: "completed" }),
      a(10, 20, { status: "completed" }),
      a(20, 30, { status: "skipped" }),
      a(30, 40),
      a(40, 50, { status: "in_progress" }),
      a(50, 60, { isOptional: true }), // optional, not started: excluded from the denominator
    ];
    const s = summarizeDay(acts, 35);
    expect(s).toMatchObject({ total: 6, completed: 2, skipped: 1, pending: 3 });
    expect(s.completionPct).toBe(Math.round((2 / 4) * 100)); // 6 - 1 skipped - 1 optional pending
  });

  it("counts an optional activity once it is started", () => {
    const s = summarizeDay([a(0, 10, { isOptional: true, status: "completed" }), a(10, 20)], 0);
    expect(s.completionPct).toBe(50);
  });

  it("is null (missing, not 0) when nothing counts", () => {
    expect(summarizeDay([], 0).completionPct).toBeNull();
    expect(summarizeDay([a(0, 10, { status: "skipped" })], 0).completionPct).toBeNull();
  });

  it("rounds", () => {
    const acts = [a(0, 1, { status: "completed" }), a(1, 2), a(2, 3)];
    expect(summarizeDay(acts, 0).completionPct).toBe(33);
  });

  it("current prefers in_progress over paused; null when none", () => {
    const p = a(0, 10, { status: "paused" });
    const ip = a(20, 30, { status: "in_progress" });
    expect(summarizeDay([p, ip], 25).current).toBe(ip);
    expect(summarizeDay([p], 5).current).toBe(p);
    expect(summarizeDay([a(0, 10)], 5).current).toBeNull();
  });

  it("next is the first upcoming that has not ended, in start order", () => {
    const early = a(0, 10);
    const later = a(100, 110);
    const mid = a(50, 60);
    expect(summarizeDay([later, mid, early], 5).next).toBe(early);
    expect(summarizeDay([later, mid, early], 20).next).toBe(mid);
    expect(summarizeDay([later, mid, early], 200).next).toBeNull();
  });

  it("next and overdue skip background (work) blocks", () => {
    const work = a(0, 500, { category: "work" });
    const snack = a(100, 110);
    const s = summarizeDay([work, snack], 50);
    expect(s.next).toBe(snack);
    expect(s.overdue).toEqual([]);
  });

  it("overdue lists upcoming, non-optional activities whose end has passed", () => {
    const late = a(0, 10);
    const optionalLate = a(0, 10, { isOptional: true });
    const done = a(0, 10, { status: "completed" });
    const future = a(100, 110);
    const s = summarizeDay([future, optionalLate, late, done], 30);
    expect(s.overdue).toEqual([late]);
  });
});
