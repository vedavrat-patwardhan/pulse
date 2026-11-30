import { describe, expect, it } from "vitest";
import { convertQuantity, defaultPortion, portionGrams, portionOptions, portionValue, stepFor } from "@/components/pulse/nutrition/portion";

const roti = {
  basis: "per_piece" as const,
  gramsPerPiece: 40,
  servings: [{ id: "s1", label: "1 roti (40 g)", grams: 40, isDefault: true }],
};
const dal = {
  basis: "per_100g" as const,
  gramsPerPiece: null,
  servings: [
    { id: "k", label: "1 katori (150 g)", grams: 150, isDefault: true },
    { id: "l", label: "1 ladle (60 g)", grams: 60, isDefault: false },
  ],
};
const oil = { basis: "per_100g" as const, gramsPerPiece: null, servings: [] };

describe("portions", () => {
  it("lists servings, pieces (per_piece foods) and the base unit", () => {
    expect(portionOptions(roti).map((p) => p.value)).toEqual(["serving:s1", "piece", "g"]);
    expect(portionOptions(dal).map((p) => p.value)).toEqual(["serving:k", "serving:l", "g"]);
    expect(portionOptions({ basis: "per_100ml", gramsPerPiece: null, servings: [] }).map((p) => p.value)).toEqual(["ml"]);
  });
  it("defaults to the default serving, else a piece, else 100 g", () => {
    expect(defaultPortion(dal)).toMatchObject({ quantity: 1, portion: { value: "serving:k" } });
    expect(defaultPortion({ ...roti, servings: [] })).toMatchObject({ quantity: 1, portion: { value: "piece" } });
    expect(defaultPortion(oil)).toMatchObject({ quantity: 100, portion: { value: "g" } });
  });
  it("resolves grams and rejects what cannot apply", () => {
    const k = portionOptions(dal)[0]!;
    expect(portionGrams(dal, 2, k)).toBe(300);
    expect(portionGrams(dal, 1, { value: "piece", label: "", unit: "piece", servingId: null })).toBeNull();
  });
  it("keeps the amount when switching portion", () => {
    const [k, , g] = portionOptions(dal) as [ReturnType<typeof portionOptions>[number], unknown, ReturnType<typeof portionOptions>[number]];
    expect(convertQuantity(dal, 1, k, g)).toBe(150);
    expect(convertQuantity(dal, 300, g, k)).toBe(2);
  });
  it("round-trips unit/serving to a select value and picks steps", () => {
    expect(portionValue("serving", "k")).toBe("serving:k");
    expect(portionValue("g", null)).toBe("g");
    expect(stepFor("g").step).toBe(10);
    expect(stepFor("serving").step).toBe(0.5);
  });
});
