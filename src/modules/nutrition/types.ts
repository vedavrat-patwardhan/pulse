// Serialisable view types shared by server use cases and client components (no Prisma imports).
import type { BandStatus, DataQuality, EntryUnit, FoodBasis, Macros, MealType, Targets } from "./domain/nutrition";

export type ServingView = { id: string; label: string; grams: number; isDefault: boolean };

export type FoodView = {
  id: string;
  name: string;
  aliases: string[];
  brand: string | null;
  basis: FoodBasis;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number | null;
  gramsPerPiece: number | null;
  dataQuality: DataQuality;
  source: string;
  notes: string | null;
  isOwn: boolean;
  isFavourite: boolean;
  version: number;
  servings: ServingView[];
};

export type RecipeIngredientView = {
  id: string;
  foodId: string;
  foodName: string;
  servingId: string | null;
  quantity: number;
  unit: EntryUnit;
  grams: number;
  macros: Macros;
};

export type RecipeView = {
  id: string;
  name: string;
  yieldServings: number;
  notes: string | null;
  version: number;
  ingredients: RecipeIngredientView[];
  perServing: Macros;
  isEstimate: boolean;
};

export type SavedMealItemView = {
  id: string;
  foodId: string | null;
  recipeId: string | null;
  name: string;
  servingId: string | null;
  quantity: number;
  unit: EntryUnit;
};

export type SavedMealView = {
  id: string;
  name: string;
  mealType: MealType | null;
  version: number;
  items: SavedMealItemView[];
  macros: Macros;
  isEstimate: boolean;
};

export type EntryView = {
  id: string;
  version: number;
  name: string;
  foodId: string | null;
  recipeId: string | null;
  servingId: string | null;
  servingLabel: string | null;
  quantity: number;
  unit: EntryUnit;
  grams: number | null;
  macros: Macros;
  isEstimate: boolean;
  /** Serving options of the logged food, for the quantity editor. */
  servings: ServingView[];
  basis: FoodBasis | null;
  gramsPerPiece: number | null;
};

export type MealView = {
  type: MealType;
  mealId: string | null;
  loggedAt: string | null;
  plannedMinute: number | null;
  entries: EntryView[];
  totals: Macros;
};

export type WaterLogView = { id: string; amountMl: number; loggedAt: string };

export type BandView = { value: number; min: number | null; max: number | null; status: BandStatus | null };

export type NutritionDay = {
  localDate: string;
  targets: Targets;
  totals: Macros;
  estimateCount: number;
  entryCount: number;
  bands: { protein: BandView; fat: BandView; fibre: BandView; kcal: BandView };
  meals: MealView[];
  water: { totalMl: number; targetMl: number | null; logs: WaterLogView[] };
};

export type WaterHistoryDay = { date: string; totalMl: number | null };
