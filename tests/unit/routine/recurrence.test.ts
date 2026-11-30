import { describe, expect, it } from "vitest";
import { matchesDate, parseRecurrence, recurrenceSchema, resolveTemplate, type Recurrence } from "@/modules/routine/domain/recurrence";

const MON = "2026-11-30";
const SAT = "2026-12-05";
const SUN = "2026-12-06";

const tpl = (over: Partial<Parameters<typeof resolveTemplate>[0][number]> & { id: string }) => ({
  active: true,
  deletedAt: null,
  recurrence: { type: "daily" },
  priority: 0,
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  ...over,
});

describe("recurrenceSchema / parseRecurrence", () => {
  it("accepts the three shapes and rejects bad ones", () => {
    expect(recurrenceSchema.safeParse({ type: "daily" }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ type: "weekly", days: [1, 3, 5] }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ type: "dates", dates: ["2026-12-25"] }).success).toBe(true);
    expect(recurrenceSchema.safeParse({ type: "weekly", days: [7] }).success).toBe(false);
    expect(recurrenceSchema.safeParse({ type: "weekly", days: [] }).success).toBe(false);
    expect(recurrenceSchema.safeParse({ type: "dates", dates: ["2026-02-30"] }).success).toBe(false);
    expect(parseRecurrence({ nope: true })).toBeNull();
  });
});

describe("matchesDate", () => {
  it("daily matches everything", () => {
    expect(matchesDate({ type: "daily" }, MON)).toBe(true);
  });
  it("weekly matches by weekday (Sun = 0)", () => {
    const rec: Recurrence = { type: "weekly", days: [1, 3, 5] };
    expect(matchesDate(rec, MON)).toBe(true);
    expect(matchesDate(rec, SAT)).toBe(false);
    expect(matchesDate({ type: "weekly", days: [0] }, SUN)).toBe(true);
  });
  it("dates matches exact dates", () => {
    expect(matchesDate({ type: "dates", dates: [SAT] }, SAT)).toBe(true);
    expect(matchesDate({ type: "dates", dates: [SAT] }, SUN)).toBe(false);
  });
});

describe("resolveTemplate", () => {
  it("returns null when nothing matches", () => {
    expect(resolveTemplate([], MON)).toBeNull();
    expect(resolveTemplate([tpl({ id: "a", recurrence: { type: "weekly", days: [2] } })], MON)).toBeNull();
  });

  it("ignores inactive, deleted and malformed templates", () => {
    const list = [
      tpl({ id: "inactive", active: false }),
      tpl({ id: "deleted", deletedAt: new Date() }),
      tpl({ id: "bad", recurrence: { type: "weekly" } }),
      tpl({ id: "ok" }),
    ];
    expect(resolveTemplate(list, MON)?.id).toBe("ok");
  });

  it("highest priority wins even over a more specific recurrence", () => {
    const list = [
      tpl({ id: "weekly", recurrence: { type: "weekly", days: [1] }, priority: 0 }),
      tpl({ id: "daily-high", recurrence: { type: "daily" }, priority: 5 }),
    ];
    expect(resolveTemplate(list, MON)?.id).toBe("daily-high");
  });

  it("on equal priority: dates beats weekly beats daily", () => {
    const daily = tpl({ id: "daily" });
    const weekly = tpl({ id: "weekly", recurrence: { type: "weekly", days: [1] } });
    const dates = tpl({ id: "dates", recurrence: { type: "dates", dates: [MON] } });
    expect(resolveTemplate([daily, weekly, dates], MON)?.id).toBe("dates");
    expect(resolveTemplate([daily, weekly], MON)?.id).toBe("weekly");
    expect(resolveTemplate([dates, daily, weekly], MON)?.id).toBe("dates");
  });

  it("on equal priority and specificity: most recently updated wins", () => {
    const older = tpl({ id: "older", updatedAt: new Date("2026-01-01T00:00:00Z") });
    const newer = tpl({ id: "newer", updatedAt: new Date("2026-06-01T00:00:00Z") });
    expect(resolveTemplate([older, newer], MON)?.id).toBe("newer");
    expect(resolveTemplate([newer, older], MON)?.id).toBe("newer");
  });
});
