import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1);
const mealType = z.enum(["breakfast", "lunch", "snack", "dinner", "other"]);
const entryUnit = z.enum(["g", "ml", "piece", "serving"]);
const basis = z.enum(["per_100g", "per_100ml", "per_piece"]);
const macro = z.number().min(0).max(10_000);
const quantity = z.number().positive().max(100_000);
const name = z.string().trim().min(1).max(120);

export const searchFoodsSchema = z.object({
  q: z.string().trim().max(80),
  limit: z.number().int().min(1).max(50).default(20),
});
export type SearchFoodsInput = z.input<typeof searchFoodsSchema>;

export const limitSchema = z.object({ limit: z.number().int().min(1).max(50).default(12) });
export type LimitInput = z.input<typeof limitSchema>;

export const toggleFavouriteSchema = z.object({ foodId: uuid, favourite: z.boolean().optional() });
export type ToggleFavouriteInput = z.input<typeof toggleFavouriteSchema>;

const servingInput = z.object({
  id: uuid.optional(),
  label: z.string().trim().min(1).max(60),
  grams: z.number().positive().max(10_000),
  isDefault: z.boolean().default(false),
});

const foodFields = {
  name,
  aliases: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  brand: z.string().trim().max(80).nullable().optional(),
  basis,
  kcal: macro,
  proteinG: macro,
  carbsG: macro,
  fatG: macro,
  fibreG: macro.nullable().optional(),
  gramsPerPiece: z.number().positive().max(5_000).nullable().optional(),
  dataQuality: z.enum(["label", "estimate"]).default("estimate"),
  notes: z.string().trim().max(500).nullable().optional(),
  servings: z.array(servingInput).max(12).default([]),
};

function requirePieceSize(v: { basis?: string; gramsPerPiece?: number | null }, ctx: z.RefinementCtx) {
  if (v.basis === "per_piece" && !v.gramsPerPiece) {
    ctx.addIssue({ code: "custom", path: ["gramsPerPiece"], message: "Per-piece foods need the grams in one piece" });
  }
}

export const createCustomFoodSchema = z.object({ id: uuid, ...foodFields }).superRefine(requirePieceSize);
export type CreateCustomFoodInput = z.input<typeof createCustomFoodSchema>;

export const updateCustomFoodSchema = z
  .object({ id: uuid, baseVersion, ...foodFields })
  .superRefine(requirePieceSize);
export type UpdateCustomFoodInput = z.input<typeof updateCustomFoodSchema>;

export const deleteByVersionSchema = z.object({ id: uuid, baseVersion });
export type DeleteByVersionInput = z.input<typeof deleteByVersionSchema>;

const ingredientInput = z.object({
  id: uuid.optional(),
  foodId: uuid,
  servingId: uuid.nullable().optional(),
  quantity,
  unit: entryUnit,
});

const recipeFields = {
  name,
  yieldServings: z.number().positive().max(1000),
  notes: z.string().trim().max(1000).nullable().optional(),
  ingredients: z.array(ingredientInput).min(1).max(40),
};
export const createRecipeSchema = z.object({ id: uuid, ...recipeFields });
export type CreateRecipeInput = z.input<typeof createRecipeSchema>;
export const updateRecipeSchema = z.object({ id: uuid, baseVersion, ...recipeFields });
export type UpdateRecipeInput = z.input<typeof updateRecipeSchema>;

const savedItemInput = z
  .object({
    foodId: uuid.nullable().optional(),
    recipeId: uuid.nullable().optional(),
    servingId: uuid.nullable().optional(),
    quantity,
    unit: entryUnit,
  })
  .refine((v) => Boolean(v.foodId) !== Boolean(v.recipeId), { message: "Each item is either a food or a recipe" });

const savedMealFields = {
  name,
  mealType: mealType.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z.array(savedItemInput).min(1).max(40),
};
export const createSavedMealSchema = z.object({ id: uuid, ...savedMealFields });
export type CreateSavedMealInput = z.input<typeof createSavedMealSchema>;
export const updateSavedMealSchema = z.object({ id: uuid, baseVersion, ...savedMealFields });
export type UpdateSavedMealInput = z.input<typeof updateSavedMealSchema>;
export const renameSavedMealSchema = z.object({ id: uuid, baseVersion, name });
export type RenameSavedMealInput = z.input<typeof renameSavedMealSchema>;
export const saveMealAsSchema = z.object({ id: uuid, mealId: uuid, name });
export type SaveMealAsInput = z.input<typeof saveMealAsSchema>;

const customEntry = z.object({
  name,
  kcal: macro,
  proteinG: macro,
  carbsG: macro,
  fatG: macro,
  fibreG: macro.nullable().optional(),
});

export const logFoodSchema = z
  .object({
    id: uuid,
    localDate: localDateSchema,
    mealType,
    foodId: uuid.nullable().optional(),
    recipeId: uuid.nullable().optional(),
    custom: customEntry.nullable().optional(),
    quantity,
    unit: entryUnit,
    servingId: uuid.nullable().optional(),
  })
  .refine((v) => [v.foodId, v.recipeId, v.custom].filter(Boolean).length === 1, {
    message: "Log exactly one of a food, a recipe or a custom entry",
  });
export type LogFoodInput = z.input<typeof logFoodSchema>;

export const updateEntryQuantitySchema = z.object({
  id: uuid,
  baseVersion,
  quantity,
  unit: entryUnit.optional(),
  servingId: uuid.nullable().optional(),
});
export type UpdateEntryQuantityInput = z.input<typeof updateEntryQuantitySchema>;

export const deleteEntrySchema = z.object({ id: uuid, baseVersion });
export type DeleteEntryInput = z.input<typeof deleteEntrySchema>;
export const restoreEntrySchema = z.object({ id: uuid });
export type RestoreEntryInput = z.input<typeof restoreEntrySchema>;

export const logSavedMealSchema = z.object({
  savedMealId: uuid,
  localDate: localDateSchema,
  mealType,
  /** Entry ids are derived from this, so replaying the call does not duplicate. */
  idPrefix: uuid,
});
export type LogSavedMealInput = z.input<typeof logSavedMealSchema>;

export const copyMealSchema = z.object({
  fromDate: localDateSchema,
  fromType: mealType,
  toDate: localDateSchema,
  toType: mealType,
  idPrefix: uuid,
});
export type CopyMealInput = z.input<typeof copyMealSchema>;

export const nutritionDaySchema = z.object({ localDate: localDateSchema });

export const logWaterSchema = z.object({
  id: uuid,
  amountMl: z.number().int().min(1).max(3000),
  at: z.coerce.date().optional(),
});
export type LogWaterInput = z.input<typeof logWaterSchema>;
export const undoWaterSchema = z.object({ id: uuid });
export type UndoWaterInput = z.input<typeof undoWaterSchema>;
export const waterHistorySchema = z.object({ days: z.number().int().min(1).max(120).default(30) });
export type WaterHistoryInput = z.input<typeof waterHistorySchema>;
