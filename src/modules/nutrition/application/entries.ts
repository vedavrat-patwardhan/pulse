import { db } from "@/lib/db";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import {
  isEstimateEntry,
  macrosFor,
  recipePerServing,
  scaleMacros,
  type EntryUnit,
  type Macros,
} from "../domain/nutrition";
import { findVisibleFoods } from "../infrastructure/nutrition-repository";
import { gramsForFood } from "./portion";

export type EntrySource = {
  foodId?: string | null;
  recipeId?: string | null;
  custom?: { name: string; kcal: number; proteinG: number; carbsG: number; fatG: number; fibreG?: number | null } | null;
  quantity: number;
  unit: EntryUnit;
  servingId?: string | null;
};

export type BuiltEntry = {
  foodId: string | null;
  recipeId: string | null;
  servingId: string | null;
  customName: string | null;
  quantity: number;
  unit: EntryUnit;
  grams: number | null;
  macros: Macros;
  isEstimate: boolean;
  /** Display name (food / recipe / custom). */
  name: string;
};

/** Resolve sources to snapshot-ready entries with two batched reads (foods, recipes). */
export async function buildEntries(userId: string, sources: readonly EntrySource[]): Promise<BuiltEntry[]> {
  const foodIds = sources.map((s) => s.foodId).filter((x): x is string => Boolean(x));
  const recipeIds = [...new Set(sources.map((s) => s.recipeId).filter((x): x is string => Boolean(x)))];
  const [foods, recipes] = await Promise.all([
    findVisibleFoods(db, userId, foodIds),
    recipeIds.length
      ? db.savedRecipe.findMany({
          where: { id: { in: recipeIds }, userId, deletedAt: null },
          include: { ingredients: { include: { food: true } } },
        })
      : Promise.resolve([]),
  ]);
  const recipeById = new Map(recipes.map((r) => [r.id, r]));

  return sources.map((s): BuiltEntry => {
    if (s.foodId) {
      const food = foods.get(s.foodId);
      if (!food) throw new NotFoundError("Food");
      const grams = gramsForFood(food, s);
      return {
        foodId: food.id,
        recipeId: null,
        servingId: s.unit === "serving" ? (s.servingId ?? null) : null,
        customName: null,
        quantity: s.quantity,
        unit: s.unit,
        grams,
        macros: macrosFor(food, grams),
        isEstimate: isEstimateEntry(food),
        name: food.name,
      };
    }
    if (s.recipeId) {
      const recipe = recipeById.get(s.recipeId);
      if (!recipe) throw new NotFoundError("Recipe");
      if (s.unit !== "serving") throw new InvalidInputError("Recipes are logged in servings.");
      const per = recipePerServing(
        recipe.ingredients.map((i) => ({ food: i.food, grams: i.grams })),
        recipe.yieldServings,
      );
      return {
        foodId: null,
        recipeId: recipe.id,
        servingId: null,
        customName: null,
        quantity: s.quantity,
        unit: "serving",
        grams: null,
        macros: scaleMacros(per.macros, s.quantity),
        isEstimate: per.isEstimate,
        name: recipe.name,
      };
    }
    const c = s.custom;
    if (!c) throw new InvalidInputError("Nothing to log.");
    // Custom values are the totals for this entry, not per unit.
    return {
      foodId: null,
      recipeId: null,
      servingId: null,
      customName: c.name,
      quantity: s.quantity,
      unit: s.unit,
      grams: null,
      macros: { kcal: c.kcal, proteinG: c.proteinG, carbsG: c.carbsG, fatG: c.fatG, fibreG: c.fibreG ?? null },
      isEstimate: isEstimateEntry({ custom: true }),
      name: c.name,
    };
  });
}
