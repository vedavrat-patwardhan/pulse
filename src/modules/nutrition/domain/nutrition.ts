// Pure nutrition rules: unit conversion, macro scaling, totals, bands, ranking. No Prisma/React imports.

export type FoodBasis = "per_100g" | "per_100ml" | "per_piece";
export type EntryUnit = "g" | "ml" | "piece" | "serving";
export type MealType = "breakfast" | "lunch" | "snack" | "dinner" | "other";
export type DataQuality = "verified" | "label" | "estimate";

export const MEAL_TYPES: readonly MealType[] = ["breakfast", "lunch", "snack", "dinner", "other"];
export const MEAL_LABEL: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  snack: "Snack",
  dinner: "Dinner",
  other: "Other",
};
/** Planned-activity titles (routine defaults) that a meal type links to. */
export const MEAL_ACTIVITY_TITLE: Partial<Record<MealType, string>> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  snack: "Snack",
  dinner: "Dinner",
};

export type Macros = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** null = unknown (missing is not zero). */
  fibreG: number | null;
};

export type FoodNutrition = {
  basis: FoodBasis;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number | null;
  gramsPerPiece: number | null;
  dataQuality: DataQuality;
};

export type ServingRef = { id: string; label: string; grams: number };

export class NutritionInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NutritionInputError";
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Quantity + unit (+ serving) -> grams (or ml for liquids). Throws when the unit cannot apply to the food. */
export function toGrams(input: {
  quantity: number;
  unit: EntryUnit;
  serving?: Pick<ServingRef, "grams"> | null;
  food: Pick<FoodNutrition, "basis" | "gramsPerPiece">;
}): number {
  const { quantity, unit, serving, food } = input;
  if (!(quantity > 0) || !Number.isFinite(quantity)) throw new NutritionInputError("Quantity must be more than zero.");
  switch (unit) {
    case "g":
      if (food.basis === "per_100ml") throw new NutritionInputError("This food is measured in ml.");
      return quantity;
    case "ml":
      if (food.basis === "per_100g") throw new NutritionInputError("This food is measured in grams.");
      return quantity;
    case "piece":
      if (food.basis !== "per_piece" || !food.gramsPerPiece) {
        throw new NutritionInputError("This food has no piece size.");
      }
      return quantity * food.gramsPerPiece;
    case "serving":
      if (!serving) throw new NutritionInputError("Pick a serving size.");
      return quantity * serving.grams;
  }
}

/** Macros for `grams` of a food (grams, or ml for liquids). per_piece foods use gramsPerPiece. */
export function macrosFor(food: FoodNutrition, grams: number): Macros {
  let factor: number;
  if (food.basis === "per_piece") {
    if (!food.gramsPerPiece) throw new NutritionInputError("This food has no piece size.");
    factor = grams / food.gramsPerPiece;
  } else {
    factor = grams / 100;
  }
  return {
    kcal: round1(food.kcal * factor),
    proteinG: round1(food.proteinG * factor),
    carbsG: round1(food.carbsG * factor),
    fatG: round1(food.fatG * factor),
    fibreG: food.fibreG === null ? null : round1(food.fibreG * factor),
  };
}

export function scaleMacros(m: Macros, factor: number): Macros {
  return {
    kcal: round1(m.kcal * factor),
    proteinG: round1(m.proteinG * factor),
    carbsG: round1(m.carbsG * factor),
    fatG: round1(m.fatG * factor),
    fibreG: m.fibreG === null ? null : round1(m.fibreG * factor),
  };
}

/** Sum of entries. Fibre is null unless at least one entry knows it (unknown is not counted as zero). */
export function sumMacros(entries: readonly Macros[]): Macros {
  const total: Macros = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: null };
  for (const e of entries) {
    total.kcal += e.kcal;
    total.proteinG += e.proteinG;
    total.carbsG += e.carbsG;
    total.fatG += e.fatG;
    if (e.fibreG !== null) total.fibreG = (total.fibreG ?? 0) + e.fibreG;
  }
  return {
    kcal: round1(total.kcal),
    proteinG: round1(total.proteinG),
    carbsG: round1(total.carbsG),
    fatG: round1(total.fatG),
    fibreG: total.fibreG === null ? null : round1(total.fibreG),
  };
}

/** Atwater estimate (4/4/9). */
export function kcalFromMacros(m: Pick<Macros, "proteinG" | "carbsG" | "fatG">): number {
  return Math.round(4 * m.proteinG + 4 * m.carbsG + 9 * m.fatG);
}

/** True when the stated kcal differs from the macro-derived figure by more than `tolerance` (fraction). */
export function kcalMismatch(m: Macros, tolerance = 0.2): boolean {
  const derived = kcalFromMacros(m);
  if (m.kcal < 5 && derived < 5) return false; // rounding noise (black coffee, tea)
  const base = Math.max(m.kcal, derived, 1);
  return Math.abs(m.kcal - derived) / base > tolerance;
}

/** An entry is an estimate when it is a custom entry or its food's data quality is "estimate". */
export function isEstimateEntry(source: { custom: true } | { dataQuality: DataQuality }): boolean {
  return "custom" in source || source.dataQuality === "estimate";
}

export type RecipeIngredientInput = { food: FoodNutrition; grams: number };

/** Recipe nutrition per serving = sum of ingredient macros / yield. Estimate if any ingredient is. */
export function recipePerServing(
  ingredients: readonly RecipeIngredientInput[],
  yieldServings: number,
): { macros: Macros; isEstimate: boolean } {
  if (!(yieldServings > 0)) throw new NutritionInputError("A recipe must yield more than zero servings.");
  const total = sumMacros(ingredients.map((i) => macrosFor(i.food, i.grams)));
  return {
    macros: scaleMacros(total, 1 / yieldServings),
    isEstimate: ingredients.some((i) => i.food.dataQuality === "estimate"),
  };
}

export type EntrySnapshot = Macros & { quantity: number; grams: number | null };

/**
 * Edit an entry's quantity: the stored snapshot is scaled proportionally (never re-read from the
 * food), so later edits to the food database do not rewrite history. When both the old and new
 * gram weights are known the ratio of grams is used (covers unit changes); otherwise the ratio of
 * quantities (recipes and custom entries).
 */
export function rescaleEntry(
  entry: EntrySnapshot,
  next: { quantity: number; grams: number | null },
): EntrySnapshot {
  if (!(next.quantity > 0)) throw new NutritionInputError("Quantity must be more than zero.");
  const factor =
    entry.grams !== null && next.grams !== null && entry.grams > 0
      ? next.grams / entry.grams
      : next.quantity / entry.quantity;
  return { ...scaleMacros(entry, factor), quantity: next.quantity, grams: next.grams };
}

export type BandStatus = "under" | "in" | "over";

/** Where a value sits against a target band. Missing target (both bounds null) -> null. */
export function bandStatus(value: number, min: number | null, max: number | null): BandStatus | null {
  if (min === null && max === null) return null;
  if (min !== null && value < min) return "under";
  if (max !== null && value > max) return "over";
  return "in";
}

export const BAND_WORDS: Record<BandStatus, string> = { under: "under", in: "in range", over: "over" };

export type Targets = {
  kcalTarget: number | null;
  proteinMinG: number | null;
  proteinMaxG: number | null;
  fatMinG: number | null;
  fatMaxG: number | null;
  fibreTargetG: number | null;
  waterTargetMl: number | null;
};

const TARGET_KEYS: (keyof Targets)[] = [
  "kcalTarget",
  "proteinMinG",
  "proteinMaxG",
  "fatMinG",
  "fatMaxG",
  "fibreTargetG",
  "waterTargetMl",
];

function pickTargets(src: Record<string, unknown>): Targets {
  const out = {} as Targets;
  for (const k of TARGET_KEYS) {
    const v = src[k];
    out[k] = typeof v === "number" ? v : null;
  }
  return out;
}

/** Targets in effect on `date`: the latest TargetHistory row with effectiveFrom <= date, else the current settings. */
export function targetsInEffect(
  history: readonly { effectiveFrom: string; snapshot: Record<string, unknown> }[],
  settings: Record<string, unknown>,
  date: string,
): Targets {
  let best: { effectiveFrom: string; snapshot: Record<string, unknown> } | null = null;
  for (const h of history) {
    if (h.effectiveFrom <= date && (!best || h.effectiveFrom > best.effectiveFrom)) best = h;
  }
  return pickTargets(best ? best.snapshot : settings);
}

export type RankInput = {
  name: string;
  aliases: readonly string[];
  isOwn: boolean;
  isFavourite: boolean;
  recentCount: number;
};

/** Search ranking: text match first, then own / favourite / recently logged foods. Returns -1 for no match. */
export function rankFood(food: RankInput, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return -1;
  const name = food.name.toLowerCase();
  const wordStart = name.split(/[\s,()/-]+/).some((w) => w.startsWith(q));
  let score = -1;
  if (name === q) score = 100;
  else if (name.startsWith(q)) score = 70;
  else if (wordStart) score = 50;
  else if (name.includes(q)) score = 30;
  for (const alias of food.aliases) {
    const a = alias.toLowerCase();
    if (a === q) score = Math.max(score, 90);
    else if (a.startsWith(q)) score = Math.max(score, 60);
    else if (a.includes(q)) score = Math.max(score, 25);
  }
  if (score < 0) return -1;
  return score + (food.isOwn ? 15 : 0) + (food.isFavourite ? 10 : 0) + Math.min(food.recentCount, 5) * 2;
}
