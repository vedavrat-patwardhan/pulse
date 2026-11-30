import { describe, expect, it } from "vitest";
import { FOOD_DEFAULTS } from "../../../prisma/seed/defaults/foods";
import { kcalMismatch } from "@/modules/nutrition/domain/nutrition";

describe("food seed data", () => {
  it("has about 150 foods with unique slugs and one default serving each", () => {
    expect(FOOD_DEFAULTS.length).toBeGreaterThanOrEqual(150);
    expect(new Set(FOOD_DEFAULTS.map((f) => f.slug)).size).toBe(FOOD_DEFAULTS.length);
    for (const f of FOOD_DEFAULTS) expect(f.servings.filter((s) => s[2])).toHaveLength(1);
  });

  it("marks composite dishes as estimates and keeps verified rare", () => {
    expect(FOOD_DEFAULTS.filter((f) => f.dataQuality === "verified").length).toBeLessThan(FOOD_DEFAULTS.length * 0.15);
    for (const f of FOOD_DEFAULTS.filter((f) => f.source === "generic recipe estimate")) expect(f.dataQuality).toBe("estimate");
  });

  it("per-piece foods carry gramsPerPiece; others do not", () => {
    for (const f of FOOD_DEFAULTS) {
      if (f.basis === "per_piece") expect(f.gramsPerPiece, f.name).toBeGreaterThan(0);
      else expect(f.gramsPerPiece, f.name).toBeNull();
    }
  });

  it("stated kcal agrees with the macros (4/4/9) within 25%", () => {
    const off = FOOD_DEFAULTS.filter((f) =>
      kcalMismatch({ kcal: f.kcal, proteinG: f.proteinG, carbsG: f.carbsG, fatG: f.fatG, fibreG: f.fibreG }, 0.25),
    ).map((f) => f.name);
    expect(off).toEqual([]);
  });
});
