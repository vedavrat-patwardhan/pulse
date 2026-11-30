import { InvalidInputError } from "@/lib/errors";
import { NutritionInputError, toGrams, type EntryUnit } from "../domain/nutrition";
import type { FoodRow } from "../infrastructure/nutrition-repository";

/** Grams for a quantity of a food, validating that the serving belongs to it. Maps domain errors to InvalidInputError. */
export function gramsForFood(
  food: FoodRow,
  p: { quantity: number; unit: EntryUnit; servingId?: string | null },
): number {
  const serving = p.servingId ? food.servings.find((s) => s.id === p.servingId) : null;
  if (p.servingId && !serving) throw new InvalidInputError("That serving does not belong to this food.");
  try {
    return toGrams({ quantity: p.quantity, unit: p.unit, serving, food });
  } catch (err) {
    if (err instanceof NutritionInputError) throw new InvalidInputError(err.message);
    throw err;
  }
}
