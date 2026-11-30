import { describe, expect, it } from "vitest";
import { deriveId } from "@/modules/nutrition/domain/ids";
import {
  bandStatus,
  isEstimateEntry,
  kcalFromMacros,
  kcalMismatch,
  macrosFor,
  NutritionInputError,
  rankFood,
  recipePerServing,
  rescaleEntry,
  sumMacros,
  targetsInEffect,
  toGrams,
  type FoodNutrition,
} from "@/modules/nutrition/domain/nutrition";

const dal: FoodNutrition = {
  basis: "per_100g", kcal: 120, proteinG: 7, carbsG: 18, fatG: 2.5, fibreG: 4, gramsPerPiece: null, dataQuality: "estimate",
};
const roti: FoodNutrition = {
  basis: "per_piece", kcal: 110, proteinG: 3.5, carbsG: 20, fatG: 2, fibreG: 3, gramsPerPiece: 40, dataQuality: "estimate",
};
const milk: FoodNutrition = {
  basis: "per_100ml", kcal: 60, proteinG: 3.2, carbsG: 4.7, fatG: 3.3, fibreG: 0, gramsPerPiece: null, dataQuality: "verified",
};

describe("toGrams", () => {
  it("passes g and ml through", () => {
    expect(toGrams({ quantity: 150, unit: "g", food: dal })).toBe(150);
    expect(toGrams({ quantity: 240, unit: "ml", food: milk })).toBe(240);
  });
  it("converts pieces via gramsPerPiece and servings via serving grams", () => {
    expect(toGrams({ quantity: 2, unit: "piece", food: roti })).toBe(80);
    expect(toGrams({ quantity: 1.5, unit: "serving", serving: { grams: 150 }, food: dal })).toBe(225);
  });
  it("rejects units that do not apply", () => {
    expect(() => toGrams({ quantity: 1, unit: "piece", food: dal })).toThrow(NutritionInputError);
    expect(() => toGrams({ quantity: 100, unit: "ml", food: dal })).toThrow(NutritionInputError);
    expect(() => toGrams({ quantity: 100, unit: "g", food: milk })).toThrow(NutritionInputError);
    expect(() => toGrams({ quantity: 1, unit: "serving", food: dal })).toThrow(NutritionInputError);
    expect(() => toGrams({ quantity: 0, unit: "g", food: dal })).toThrow(NutritionInputError);
  });
});

describe("macrosFor", () => {
  it("scales per-100g foods", () => {
    expect(macrosFor(dal, 150)).toEqual({ kcal: 180, proteinG: 10.5, carbsG: 27, fatG: 3.8, fibreG: 6 });
  });
  it("scales per-piece foods by pieces (grams / gramsPerPiece)", () => {
    expect(macrosFor(roti, 80)).toEqual({ kcal: 220, proteinG: 7, carbsG: 40, fatG: 4, fibreG: 6 });
  });
  it("keeps unknown fibre as null, not zero", () => {
    expect(macrosFor({ ...dal, fibreG: null }, 100).fibreG).toBeNull();
  });
});

describe("sumMacros", () => {
  it("adds entries and keeps fibre null only when nothing knows it", () => {
    const a = { kcal: 100, proteinG: 5, carbsG: 10, fatG: 2, fibreG: null };
    const b = { kcal: 50, proteinG: 1, carbsG: 8, fatG: 1, fibreG: 2 };
    expect(sumMacros([a, b])).toEqual({ kcal: 150, proteinG: 6, carbsG: 18, fatG: 3, fibreG: 2 });
    expect(sumMacros([a]).fibreG).toBeNull();
    expect(sumMacros([])).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: null });
  });
});

describe("kcal check", () => {
  it("derives kcal with 4/4/9", () => {
    expect(kcalFromMacros({ proteinG: 10, carbsG: 20, fatG: 5 })).toBe(165);
  });
  it("flags large mismatches only", () => {
    expect(kcalMismatch({ kcal: 170, proteinG: 10, carbsG: 20, fatG: 5, fibreG: null })).toBe(false);
    expect(kcalMismatch({ kcal: 400, proteinG: 10, carbsG: 20, fatG: 5, fibreG: null })).toBe(true);
    expect(kcalMismatch({ kcal: 1, proteinG: 0.1, carbsG: 0, fatG: 0, fibreG: null })).toBe(false);
  });
});

describe("isEstimateEntry", () => {
  it("propagates from custom entries and estimate-quality foods", () => {
    expect(isEstimateEntry({ custom: true })).toBe(true);
    expect(isEstimateEntry({ dataQuality: "estimate" })).toBe(true);
    expect(isEstimateEntry({ dataQuality: "label" })).toBe(false);
    expect(isEstimateEntry({ dataQuality: "verified" })).toBe(false);
  });
});

describe("recipePerServing", () => {
  it("sums ingredients and divides by yield", () => {
    const r = recipePerServing(
      [
        { food: dal, grams: 300 },
        { food: milk, grams: 100 },
      ],
      2,
    );
    expect(r.macros.kcal).toBe(210);
    expect(r.macros.proteinG).toBe(12.1);
    expect(r.isEstimate).toBe(true);
  });
  it("is not an estimate when no ingredient is", () => {
    expect(recipePerServing([{ food: milk, grams: 200 }], 1).isEstimate).toBe(false);
  });
  it("rejects a non-positive yield", () => {
    expect(() => recipePerServing([{ food: milk, grams: 200 }], 0)).toThrow(NutritionInputError);
  });
});

describe("rescaleEntry", () => {
  const entry = { kcal: 220, proteinG: 7, carbsG: 40, fatG: 4, fibreG: 6, quantity: 2, grams: 80 };
  it("scales the snapshot by grams when known", () => {
    const e = rescaleEntry(entry, { quantity: 3, grams: 120 });
    expect(e).toMatchObject({ kcal: 330, proteinG: 10.5, quantity: 3, grams: 120 });
  });
  it("handles unit changes through grams", () => {
    expect(rescaleEntry(entry, { quantity: 160, grams: 160 }).kcal).toBe(440);
  });
  it("falls back to the quantity ratio for recipes and custom entries", () => {
    const e = rescaleEntry({ ...entry, grams: null }, { quantity: 1, grams: null });
    expect(e.kcal).toBe(110);
    expect(e.grams).toBeNull();
  });
  it("does not need the food (immutable snapshot)", () => {
    // The function only sees the snapshot; a changed food cannot affect it.
    expect(rescaleEntry(entry, { quantity: 2, grams: 80 })).toMatchObject({ kcal: 220 });
  });
  it("rejects zero quantity", () => {
    expect(() => rescaleEntry(entry, { quantity: 0, grams: 0 })).toThrow(NutritionInputError);
  });
});

describe("bandStatus", () => {
  it("reports under / in / over", () => {
    expect(bandStatus(100, 130, 145)).toBe("under");
    expect(bandStatus(130, 130, 145)).toBe("in");
    expect(bandStatus(145, 130, 145)).toBe("in");
    expect(bandStatus(146, 130, 145)).toBe("over");
  });
  it("supports one-sided bands and returns null without a target", () => {
    expect(bandStatus(10, 30, null)).toBe("under");
    expect(bandStatus(50, 30, null)).toBe("in");
    expect(bandStatus(2300, null, 2200)).toBe("over");
    expect(bandStatus(5, null, null)).toBeNull();
  });
});

describe("targetsInEffect", () => {
  const settings = { kcalTarget: 2400, proteinMinG: 140, proteinMaxG: 150, waterTargetMl: 3500 };
  const history = [
    { effectiveFrom: "2026-10-01", snapshot: { kcalTarget: 2000, proteinMinG: 120, proteinMaxG: 130, waterTargetMl: 3000 } },
    { effectiveFrom: "2026-11-01", snapshot: { kcalTarget: 2200, proteinMinG: 130, proteinMaxG: 145, waterTargetMl: 3000 } },
  ];
  it("uses the latest history row on or before the date", () => {
    expect(targetsInEffect(history, settings, "2026-10-15").kcalTarget).toBe(2000);
    expect(targetsInEffect(history, settings, "2026-11-01").kcalTarget).toBe(2200);
    expect(targetsInEffect(history, settings, "2026-12-30").proteinMaxG).toBe(145);
  });
  it("falls back to the current settings before any history, with missing as null", () => {
    const t = targetsInEffect(history, settings, "2026-09-01");
    expect(t.kcalTarget).toBe(2400);
    expect(t.fatMinG).toBeNull();
  });
});

describe("rankFood", () => {
  const base = { aliases: [] as string[], isOwn: false, isFavourite: false, recentCount: 0 };
  it("ranks exact > prefix > word start > contains, and misses as -1", () => {
    const s = (name: string) => rankFood({ ...base, name }, "dal");
    expect(s("Dal")).toBeGreaterThan(s("Dal makhani"));
    expect(s("Dal makhani")).toBeGreaterThan(s("Toor dal"));
    expect(s("Toor dal")).toBeGreaterThan(s("Chanadal mix"));
    expect(s("Chanadal mix")).toBeGreaterThan(0);
    expect(s("Roti")).toBe(-1);
  });
  it("matches aliases and boosts own, favourite and recent foods", () => {
    expect(rankFood({ ...base, name: "Curd", aliases: ["dahi"] }, "dahi")).toBeGreaterThan(0);
    const plain = rankFood({ ...base, name: "Poha" }, "poha");
    expect(rankFood({ ...base, name: "Poha", isOwn: true }, "poha")).toBeGreaterThan(plain);
    expect(rankFood({ ...base, name: "Poha", isFavourite: true }, "poha")).toBeGreaterThan(plain);
    expect(rankFood({ ...base, name: "Poha", recentCount: 3 }, "poha")).toBeGreaterThan(plain);
  });
});

describe("deriveId", () => {
  it("is deterministic, distinct per index and uuid-shaped", () => {
    const seed = "0198f8f0-0000-7000-8000-000000000000";
    expect(deriveId(seed, 0)).toBe(deriveId(seed, 0));
    expect(deriveId(seed, 0)).not.toBe(deriveId(seed, 1));
    expect(deriveId(seed, 0)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
