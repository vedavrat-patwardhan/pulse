import { uuidv7 } from "uuidv7";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { macrosFor, NutritionInputError, recipePerServing } from "../domain/nutrition";
import { findVisibleFoods, type FoodRow } from "../infrastructure/nutrition-repository";
import {
  createRecipeSchema,
  deleteByVersionSchema,
  updateRecipeSchema,
  type CreateRecipeInput,
  type DeleteByVersionInput,
  type UpdateRecipeInput,
} from "../schemas";
import type { RecipeView } from "../types";
import { gramsForFood } from "./portion";

type RecipeRow = NonNullable<Awaited<ReturnType<typeof loadRecipeRow>>>;

const recipeInclude = { ingredients: { orderBy: { order: "asc" as const }, include: { food: true } } };

async function loadRecipeRow(userId: string, id: string) {
  return db.savedRecipe.findFirst({ where: { id, userId, deletedAt: null }, include: recipeInclude });
}

export function toRecipeView(row: RecipeRow): RecipeView {
  const per = recipePerServing(
    row.ingredients.map((i) => ({ food: i.food, grams: i.grams })),
    row.yieldServings,
  );
  return {
    id: row.id,
    name: row.name,
    yieldServings: row.yieldServings,
    notes: row.notes,
    version: row.version,
    perServing: per.macros,
    isEstimate: per.isEstimate,
    ingredients: row.ingredients.map((i) => ({
      id: i.id,
      foodId: i.foodId,
      foodName: i.food.name,
      servingId: i.servingId,
      quantity: i.quantity,
      unit: i.unit,
      grams: i.grams,
      macros: macrosFor(i.food, i.grams),
    })),
  };
}

async function ingredientRows(
  userId: string,
  recipeId: string,
  ingredients: CreateRecipeInput["ingredients"],
) {
  const foods = await findVisibleFoods(db, userId, ingredients.map((i) => i.foodId));
  return ingredients.map((ing, order) => {
    const food: FoodRow | undefined = foods.get(ing.foodId);
    if (!food) throw new NotFoundError("Food");
    return {
      id: ing.id ?? uuidv7(),
      userId,
      recipeId,
      foodId: ing.foodId,
      servingId: ing.servingId ?? null,
      quantity: ing.quantity,
      unit: ing.unit,
      grams: gramsForFood(food, ing),
      order,
    };
  });
}

function assertYield(yieldServings: number) {
  try {
    recipePerServing([], yieldServings);
  } catch (err) {
    if (err instanceof NutritionInputError) throw new InvalidInputError(err.message);
    throw err;
  }
}

export async function listRecipes(ctx: Ctx): Promise<RecipeView[]> {
  const rows = await db.savedRecipe.findMany({
    where: { userId: ctx.userId, deletedAt: null },
    orderBy: { name: "asc" },
    include: recipeInclude,
  });
  return rows.map(toRecipeView);
}

export async function getRecipe(ctx: Ctx, id: string): Promise<RecipeView> {
  const row = await loadRecipeRow(ctx.userId, id);
  if (!row) throw new NotFoundError("Recipe");
  return toRecipeView(row);
}

export async function createRecipe(ctx: Ctx, input: CreateRecipeInput): Promise<RecipeView> {
  const data = createRecipeSchema.parse(input);
  assertYield(data.yieldServings);
  const existing = await db.savedRecipe.findUnique({ where: { id: data.id } });
  if (existing) return getRecipe(ctx, data.id);
  const rows = await ingredientRows(ctx.userId, data.id, data.ingredients);
  await db.$transaction(async (tx) => {
    await tx.savedRecipe.create({
      data: { id: data.id, userId: ctx.userId, name: data.name, yieldServings: data.yieldServings, notes: data.notes ?? null },
    });
    await tx.recipeIngredient.createMany({ data: rows });
  });
  return getRecipe(ctx, data.id);
}

/** Replaces the ingredient list. Past meal entries keep their snapshot macros. */
export async function updateRecipe(ctx: Ctx, input: UpdateRecipeInput): Promise<RecipeView> {
  const data = updateRecipeSchema.parse(input);
  assertYield(data.yieldServings);
  const before = await loadRecipeRow(ctx.userId, data.id);
  if (!before) throw new NotFoundError("Recipe");
  if (before.version !== data.baseVersion) throw new ConflictError("SavedRecipe", data.id, before.version);
  const rows = await ingredientRows(ctx.userId, data.id, data.ingredients);
  await db.$transaction(async (tx) => {
    const res = await tx.savedRecipe.updateMany({
      where: { id: data.id, userId: ctx.userId, version: data.baseVersion, deletedAt: null },
      data: { name: data.name, yieldServings: data.yieldServings, notes: data.notes ?? null, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("SavedRecipe", data.id, data.baseVersion + 1);
    await tx.recipeIngredient.deleteMany({ where: { recipeId: data.id, userId: ctx.userId } });
    await tx.recipeIngredient.createMany({ data: rows });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "saved_recipe",
      entityId: data.id,
      action: "update",
      before: toRecipeView(before),
      after: data,
      actor: "user",
    });
  });
  return getRecipe(ctx, data.id);
}

export async function deleteRecipe(ctx: Ctx, input: DeleteByVersionInput): Promise<{ id: string }> {
  const { id, baseVersion } = deleteByVersionSchema.parse(input);
  const before = await loadRecipeRow(ctx.userId, id);
  if (!before) throw new NotFoundError("Recipe");
  if (before.version !== baseVersion) throw new ConflictError("SavedRecipe", id, before.version);
  await db.$transaction(async (tx) => {
    const res = await tx.savedRecipe.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("SavedRecipe", id, baseVersion + 1);
    await writeAudit(tx, { userId: ctx.userId, entity: "saved_recipe", entityId: id, action: "delete", before: toRecipeView(before), actor: "user" });
  });
  return { id };
}
