import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES } from "@/modules/routine/domain/defaults";
import { resolveTemplate } from "@/modules/routine/domain/recurrence";
import { ROUTINE_CATEGORIES } from "@/modules/routine/domain/categories";

const asRows = DEFAULT_TEMPLATES.map((t, i) => ({
  ...t,
  active: true,
  updatedAt: new Date(2026, 0, i + 1),
}));

describe("DEFAULT_TEMPLATES", () => {
  it("resolves exactly one template for every weekday", () => {
    const expected: Record<string, string> = {
      "2026-11-30": "Gym day", // Mon
      "2026-12-01": "Run day", // Tue
      "2026-12-02": "Gym day",
      "2026-12-03": "Run day",
      "2026-12-04": "Gym day",
      "2026-12-05": "Yoga & recovery day", // Sat
      "2026-12-06": "Rest day", // Sun
    };
    for (const [date, name] of Object.entries(expected)) {
      expect(resolveTemplate(asRows, date)?.name, date).toBe(name);
    }
  });

  it("items are valid: known categories, positive durations, inside the day, no work on Sat/Sun", () => {
    for (const t of DEFAULT_TEMPLATES) {
      for (const item of t.items) {
        expect(ROUTINE_CATEGORIES).toContain(item.category);
        expect(item.durationMin).toBeGreaterThan(0);
        expect(item.startMinute + item.durationMin).toBeLessThanOrEqual(1440);
      }
    }
    for (const name of ["Yoga & recovery day", "Rest day"]) {
      const t = DEFAULT_TEMPLATES.find((x) => x.name === name)!;
      expect(t.items.some((i) => i.category === "work")).toBe(false);
    }
  });

  it("the gym and run days carry the workout with a session link; rest day has none", () => {
    const gym = DEFAULT_TEMPLATES.find((t) => t.name === "Gym day")!;
    const w = gym.items.find((i) => i.category === "gym")!;
    expect([w.startMinute, w.startMinute + w.durationMin]).toEqual([370, 445]);
    expect(w.links).toEqual({ sessionKind: "gym" });
    const run = DEFAULT_TEMPLATES.find((t) => t.name === "Run day")!;
    const r = run.items.find((i) => i.category === "run")!;
    expect([r.startMinute, r.startMinute + r.durationMin]).toEqual([370, 420]);
    const rest = DEFAULT_TEMPLATES.find((t) => t.name === "Rest day")!;
    expect(rest.items.some((i) => ["gym", "run", "yoga"].includes(i.category))).toBe(false);
    expect(rest.items.find((i) => i.title === "Easy walk")).toMatchObject({ startMinute: 420, durationMin: 30 });
  });

  it("wake, work and sleep are fixed; the snack is not optional", () => {
    const gym = DEFAULT_TEMPLATES.find((t) => t.name === "Gym day")!;
    for (const i of gym.items.filter((x) => ["wake", "work", "sleep"].includes(x.category))) {
      expect(i.isFixed, i.title).toBe(true);
    }
    expect(gym.items.find((i) => i.title === "Snack")?.isOptional).toBe(false);
    expect(gym.items.find((i) => i.title === "Optional plant protein")?.isOptional).toBe(true);
    expect(gym.items.find((i) => i.category === "sleep")).toMatchObject({ startMinute: 1320, durationMin: 5 });
  });
});
