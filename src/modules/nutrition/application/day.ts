import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { fromDbDate, toDbDate } from "@/lib/local-date";
import {
  bandStatus,
  MEAL_ACTIVITY_TITLE,
  MEAL_TYPES,
  sumMacros,
  targetsInEffect,
  type MealType,
} from "../domain/nutrition";
import { foodInclude } from "../infrastructure/nutrition-repository";
import { nutritionDaySchema } from "../schemas";
import type { BandView, EntryView, MealView, NutritionDay } from "../types";
import { getWaterLogs } from "./water";

const band = (value: number, min: number | null, max: number | null): BandView => ({
  value,
  min,
  max,
  status: bandStatus(value, min, max),
});

/** Everything the /nutrition day view needs, with the targets that applied on that date. */
export async function getNutritionDay(ctx: Ctx, input: { localDate: string }): Promise<NutritionDay> {
  const { localDate } = nutritionDaySchema.parse(input);
  const date = toDbDate(localDate);
  const [settings, history, meals, plan, waterLogs] = await Promise.all([
    db.userSettings.findUnique({ where: { userId: ctx.userId } }),
    db.targetHistory.findMany({
      where: { userId: ctx.userId, effectiveFrom: { lte: date } },
      orderBy: { effectiveFrom: "desc" },
      take: 1,
    }),
    db.meal.findMany({
      where: { userId: ctx.userId, localDate: date, deletedAt: null },
      orderBy: { createdAt: "asc" },
      include: {
        entries: {
          where: { deletedAt: null },
          orderBy: { loggedAt: "asc" },
          include: { food: { include: foodInclude(ctx.userId) }, recipe: { select: { name: true } } },
        },
      },
    }),
    db.dailyPlan.findUnique({
      where: { userId_localDate: { userId: ctx.userId, localDate: date } },
      select: {
        activities: {
          where: { userId: ctx.userId, category: "meal", deletedAt: null },
          select: { title: true, plannedStartMinute: true },
        },
      },
    }),
    getWaterLogs(ctx, localDate),
  ]);

  const targets = targetsInEffect(
    history.map((h) => ({
      effectiveFrom: fromDbDate(h.effectiveFrom),
      snapshot: (h.snapshot ?? {}) as Record<string, unknown>,
    })),
    (settings ?? {}) as Record<string, unknown>,
    localDate,
  );

  const plannedByTitle = new Map(plan?.activities.map((a) => [a.title, a.plannedStartMinute]) ?? []);

  const views: MealView[] = [];
  for (const type of MEAL_TYPES as readonly MealType[]) {
    const ofType = meals.filter((m) => m.type === type);
    if (type === "other" && ofType.length === 0) continue;
    const entries: EntryView[] = ofType.flatMap((m) =>
      m.entries.map((e) => ({
        id: e.id,
        version: e.version,
        name: e.food?.name ?? e.recipe?.name ?? e.customName ?? "Food",
        foodId: e.foodId,
        recipeId: e.recipeId,
        servingId: e.servingId,
        servingLabel: e.food?.servings.find((s) => s.id === e.servingId)?.label ?? null,
        quantity: e.quantity,
        unit: e.unit,
        grams: e.grams,
        macros: { kcal: e.kcal, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, fibreG: e.fibreG },
        isEstimate: e.isEstimate,
        servings: e.food?.servings.map((s) => ({ id: s.id, label: s.label, grams: s.grams, isDefault: s.isDefault })) ?? [],
        basis: e.food?.basis ?? null,
        gramsPerPiece: e.food?.gramsPerPiece ?? null,
      })),
    );
    const title = MEAL_ACTIVITY_TITLE[type];
    views.push({
      type,
      mealId: ofType[0]?.id ?? null,
      loggedAt: ofType[0]?.loggedAt.toISOString() ?? null,
      plannedMinute: title ? (plannedByTitle.get(title) ?? null) : null,
      entries,
      totals: sumMacros(entries.map((e) => e.macros)),
    });
  }

  const all = views.flatMap((m) => m.entries);
  const totals = sumMacros(all.map((e) => e.macros));
  const totalMl = waterLogs.reduce((n, l) => n + l.amountMl, 0);

  return {
    localDate,
    targets,
    totals,
    estimateCount: all.filter((e) => e.isEstimate).length,
    entryCount: all.length,
    bands: {
      protein: band(totals.proteinG, targets.proteinMinG, targets.proteinMaxG),
      fat: band(totals.fatG, targets.fatMinG, targets.fatMaxG),
      fibre: totals.fibreG === null ? { value: 0, min: targets.fibreTargetG, max: null, status: null } : band(totals.fibreG, targets.fibreTargetG, null),
      kcal: band(totals.kcal, null, targets.kcalTarget),
    },
    meals: views,
    water: { totalMl, targetMl: targets.waterTargetMl, logs: waterLogs },
  };
}

/** Id, entry count and calories of one meal slot (for "Repeat yesterday's lunch" and "Save this meal as"). */
export async function getMealSummary(
  ctx: Ctx,
  input: { localDate: string; type: MealType },
): Promise<{ mealId: string | null; count: number; kcal: number }> {
  const { localDate } = nutritionDaySchema.parse({ localDate: input.localDate });
  const meals = await db.meal.findMany({
    where: { userId: ctx.userId, localDate: toDbDate(localDate), type: input.type, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, entries: { where: { deletedAt: null }, select: { kcal: true } } },
  });
  const entries = meals.flatMap((m) => m.entries);
  return {
    mealId: meals[0]?.id ?? null,
    count: entries.length,
    kcal: Math.round(entries.reduce((n, e) => n + e.kcal, 0)),
  };
}
