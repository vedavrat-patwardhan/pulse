import { describe, expect, it } from "vitest";
import { parseHHMM, toHHMM } from "@/modules/assistant/domain/hhmm";
import { describeRecurrence, itemLabel, matchesItem, titleMatches } from "@/modules/assistant/domain/routine-match";

const snack = { title: "Snack", category: "meal" as const, startMinute: 960 };

describe("hh:mm", () => {
  it("parses clock times and rejects the rest", () => {
    expect(parseHHMM("16:00")).toBe(960);
    expect(parseHHMM("5:45")).toBe(345);
    expect(parseHHMM("24:00")).toBeNull();
    expect(parseHHMM("16:60")).toBeNull();
    expect(parseHHMM("4pm")).toBeNull();
  });
  it("formats and wraps past midnight", () => {
    expect(toHHMM(960)).toBe("16:00");
    expect(toHHMM(1500)).toBe("01:00");
  });
});

describe("routine item matching", () => {
  it("matches titles by whole words, case-insensitively", () => {
    expect(titleMatches("Evening Snack", "snack")).toBe(true);
    expect(titleMatches("Snack", "SNACK")).toBe(true);
    expect(titleMatches("Snacking", "snack")).toBe(false);
    expect(titleMatches("Post-meal walk", "meal walk")).toBe(true);
    expect(titleMatches("Snack", "afternoon snack")).toBe(false);
  });
  it("needs every given criterion", () => {
    expect(matchesItem(snack, { title: "snack", startMinute: 960 })).toBe(true);
    expect(matchesItem(snack, { title: "snack", startMinute: 900 })).toBe(false);
    expect(matchesItem(snack, { category: "meal", startMinute: 960 })).toBe(true);
    expect(matchesItem(snack, { title: "snack", category: "walk" })).toBe(false);
  });
  it("never matches everything when no title or category is given", () => {
    expect(matchesItem(snack, {})).toBe(false);
    expect(matchesItem(snack, { startMinute: 960 })).toBe(false);
  });
  it("labels items like the receipts do", () => {
    expect(itemLabel(snack)).toBe("Snack (16:00)");
  });
  it("describes recurrences", () => {
    expect(describeRecurrence({ type: "daily" })).toBe("Every day");
    expect(describeRecurrence({ type: "weekly", days: [0, 6, 1] })).toBe("Mon, Sat, Sun");
    expect(describeRecurrence({ type: "dates", dates: ["2026-12-01"] })).toBe("1 specific date");
    expect(describeRecurrence(null)).toBe("Unknown");
  });
});
