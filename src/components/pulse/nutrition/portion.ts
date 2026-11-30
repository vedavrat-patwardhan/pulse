import { NutritionInputError, toGrams, type EntryUnit, type FoodBasis } from "@/modules/nutrition/domain/nutrition";
import type { ServingView } from "@/modules/nutrition/types";

/** What a food needs to offer portions (a FoodView, or the food-ish part of a logged entry). */
export type PortionFood = { basis: FoodBasis; gramsPerPiece: number | null; servings: ServingView[] };

export type Portion = { value: string; label: string; unit: EntryUnit; servingId: string | null };

export function portionOptions(food: PortionFood): Portion[] {
  const out: Portion[] = food.servings.map((s) => ({
    value: `serving:${s.id}`,
    label: s.label,
    unit: "serving" as const,
    servingId: s.id,
  }));
  if (food.basis === "per_piece" && food.gramsPerPiece) {
    out.push({ value: "piece", label: "pieces", unit: "piece", servingId: null });
  }
  if (food.basis === "per_100ml") out.push({ value: "ml", label: "millilitres (ml)", unit: "ml", servingId: null });
  else out.push({ value: "g", label: "grams (g)", unit: "g", servingId: null });
  return out;
}

export function portionValue(unit: EntryUnit, servingId: string | null): string {
  return unit === "serving" && servingId ? `serving:${servingId}` : unit;
}

/** The food's default serving x 1, else one piece, else 100 g / ml. */
export function defaultPortion(food: PortionFood): { quantity: number; portion: Portion } {
  const options = portionOptions(food);
  const def = food.servings.find((s) => s.isDefault) ?? food.servings[0];
  if (def) return { quantity: 1, portion: options.find((p) => p.servingId === def.id) ?? options[0]! };
  const piece = options.find((p) => p.unit === "piece");
  if (piece) return { quantity: 1, portion: piece };
  return { quantity: 100, portion: options[options.length - 1]! };
}

export function stepFor(unit: EntryUnit): { step: number; largeStep: number; min: number } {
  return unit === "g" || unit === "ml" ? { step: 10, largeStep: 50, min: 1 } : { step: 0.5, largeStep: 1, min: 0.25 };
}

/** Quantity/portion -> grams (or ml), or null when it cannot be resolved. */
export function portionGrams(food: PortionFood, quantity: number, portion: Portion): number | null {
  const serving = portion.servingId ? food.servings.find((s) => s.id === portion.servingId) : null;
  try {
    return toGrams({ quantity, unit: portion.unit, serving, food });
  } catch (err) {
    if (err instanceof NutritionInputError) return null;
    throw err;
  }
}

/** Convert when the unit changes so the amount stays about the same (e.g. 150 g -> 1 katori). */
export function convertQuantity(food: PortionFood, quantity: number, from: Portion, to: Portion): number {
  const grams = portionGrams(food, quantity, from);
  if (grams === null) return quantity;
  const one = portionGrams(food, 1, to);
  if (one === null || one <= 0) return quantity;
  const raw = grams / one;
  const q = to.unit === "g" || to.unit === "ml" ? Math.round(raw) : Math.round(raw * 4) / 4;
  return Math.max(q, to.unit === "g" || to.unit === "ml" ? 1 : 0.25);
}
