"use server";

import { runAction } from "@/lib/run-action";
import {
  copyMeal,
  createCustomFood,
  createRecipe,
  createSavedMeal,
  deleteCustomFood,
  deleteEntry,
  deleteRecipe,
  deleteSavedMeal,
  foodsByIds,
  listCustomFoods,
  listFavourites,
  listRecipes,
  listSavedMeals,
  logFood,
  logSavedMeal,
  logWater,
  recentFoods,
  renameSavedMeal,
  restoreEntry,
  saveMealAs,
  searchFoods,
  toggleFavourite,
  undoWater,
  updateCustomFood,
  updateEntryQuantity,
  updateRecipe,
  type CopyMealInput,
  type CreateCustomFoodInput,
  type CreateRecipeInput,
  type CreateSavedMealInput,
  type DeleteByVersionInput,
  type DeleteEntryInput,
  type LimitInput,
  type LogFoodInput,
  type LogSavedMealInput,
  type LogWaterInput,
  type RenameSavedMealInput,
  type RestoreEntryInput,
  type SaveMealAsInput,
  type SearchFoodsInput,
  type ToggleFavouriteInput,
  type UndoWaterInput,
  type UpdateCustomFoodInput,
  type UpdateEntryQuantityInput,
  type UpdateRecipeInput,
} from "@/modules/nutrition";

const PATHS = ["/nutrition", "/today"] as const;
const FOODS = ["/nutrition/foods", "/nutrition"] as const;

// Reads (no revalidation): used by the log sheet and managers.
export async function searchFoodsAction(input: SearchFoodsInput) {
  return runAction([], (ctx) => searchFoods(ctx, input));
}
export async function recentFoodsAction(input: LimitInput = {}) {
  return runAction([], (ctx) => recentFoods(ctx, input));
}
export async function listFavouritesAction() {
  return runAction([], (ctx) => listFavourites(ctx));
}
export async function listSavedMealsAction() {
  return runAction([], (ctx) => listSavedMeals(ctx));
}
export async function listRecipesAction() {
  return runAction([], (ctx) => listRecipes(ctx));
}
export async function foodsByIdsAction(ids: string[]) {
  return runAction([], (ctx) => foodsByIds(ctx, ids));
}
export async function listCustomFoodsAction() {
  return runAction([], (ctx) => listCustomFoods(ctx));
}

// Logging.
export async function logFoodAction(input: LogFoodInput) {
  return runAction(PATHS, (ctx) => logFood(ctx, input));
}
export async function updateEntryQuantityAction(input: UpdateEntryQuantityInput) {
  return runAction(PATHS, async (ctx) => {
    const e = await updateEntryQuantity(ctx, input);
    return { id: e.id, version: e.version };
  });
}
export async function deleteEntryAction(input: DeleteEntryInput) {
  return runAction(PATHS, (ctx) => deleteEntry(ctx, input));
}
export async function restoreEntryAction(input: RestoreEntryInput) {
  return runAction(PATHS, (ctx) => restoreEntry(ctx, input));
}
export async function logSavedMealAction(input: LogSavedMealInput) {
  return runAction(PATHS, (ctx) => logSavedMeal(ctx, input));
}
export async function copyMealAction(input: CopyMealInput) {
  return runAction(PATHS, (ctx) => copyMeal(ctx, input));
}
export async function saveMealAsAction(input: SaveMealAsInput) {
  return runAction(FOODS, (ctx) => saveMealAs(ctx, input));
}

// Foods, recipes, saved meals.
export async function toggleFavouriteAction(input: ToggleFavouriteInput) {
  return runAction(FOODS, (ctx) => toggleFavourite(ctx, input));
}
export async function createCustomFoodAction(input: CreateCustomFoodInput) {
  return runAction(FOODS, (ctx) => createCustomFood(ctx, input));
}
export async function updateCustomFoodAction(input: UpdateCustomFoodInput) {
  return runAction(FOODS, (ctx) => updateCustomFood(ctx, input));
}
export async function deleteCustomFoodAction(input: DeleteByVersionInput) {
  return runAction(FOODS, (ctx) => deleteCustomFood(ctx, input));
}
export async function createRecipeAction(input: CreateRecipeInput) {
  return runAction(FOODS, (ctx) => createRecipe(ctx, input));
}
export async function updateRecipeAction(input: UpdateRecipeInput) {
  return runAction(FOODS, (ctx) => updateRecipe(ctx, input));
}
export async function deleteRecipeAction(input: DeleteByVersionInput) {
  return runAction(FOODS, (ctx) => deleteRecipe(ctx, input));
}
export async function createSavedMealAction(input: CreateSavedMealInput) {
  return runAction(FOODS, (ctx) => createSavedMeal(ctx, input));
}
export async function renameSavedMealAction(input: RenameSavedMealInput) {
  return runAction(FOODS, (ctx) => renameSavedMeal(ctx, input));
}
export async function deleteSavedMealAction(input: DeleteByVersionInput) {
  return runAction(FOODS, (ctx) => deleteSavedMeal(ctx, input));
}

// Water.
const WATER = ["/nutrition", "/nutrition/water", "/today"] as const;
export async function logWaterAction(input: LogWaterInput) {
  return runAction(WATER, (ctx) => logWater(ctx, input));
}
export async function undoWaterAction(input: UndoWaterInput) {
  return runAction(WATER, (ctx) => undoWater(ctx, input));
}
