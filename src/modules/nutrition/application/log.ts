import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { MEAL_ACTIVITY_TITLE, rescaleEntry, type MealType } from "../domain/nutrition";
import { deriveId } from "../domain/ids";
import { foodInclude } from "../infrastructure/nutrition-repository";
import {
  copyMealSchema,
  deleteEntrySchema,
  logFoodSchema,
  logSavedMealSchema,
  restoreEntrySchema,
  updateEntryQuantitySchema,
  type CopyMealInput,
  type DeleteEntryInput,
  type LogFoodInput,
  type LogSavedMealInput,
  type RestoreEntryInput,
  type UpdateEntryQuantityInput,
} from "../schemas";
import { buildEntries, type BuiltEntry } from "./entries";
import { gramsForFood } from "./portion";

type Tx = Prisma.TransactionClient;
const TX_OPTS = { timeout: 20_000, maxWait: 10_000 };

/**
 * Finds the (date, type) meal or creates it, serialised per (user, date, type) so concurrent
 * first logs do not create two meals. Links the matching planned meal activity when unlinked
 * (never completes it).
 */
async function ensureMeal(tx: Tx, userId: string, localDate: string, type: MealType, now: Date): Promise<string> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`meal:${userId}:${localDate}:${type}`}))`;
  const date = toDbDate(localDate);
  let meal = await tx.meal.findFirst({
    where: { userId, localDate: date, type, label: null, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!meal) {
    meal = await tx.meal.create({
      data: { id: uuidv7(), userId, localDate: date, type, loggedAt: now },
      select: { id: true },
    });
  }
  const title = MEAL_ACTIVITY_TITLE[type];
  if (title) {
    const activity = await tx.plannedActivity.findFirst({
      where: { userId, category: "meal", title, deletedAt: null, dailyPlan: { userId, localDate: date } },
      select: { id: true, mealId: true },
      orderBy: { plannedStartMinute: "asc" },
    });
    if (activity && !activity.mealId) {
      await tx.plannedActivity.updateMany({ where: { id: activity.id, userId, mealId: null }, data: { mealId: meal.id } });
    }
  }
  return meal.id;
}

const entryData = (userId: string, mealId: string, id: string, e: BuiltEntry, now: Date): Prisma.MealEntryCreateManyInput => ({
  id,
  userId,
  mealId,
  foodId: e.foodId,
  recipeId: e.recipeId,
  servingId: e.servingId,
  customName: e.customName,
  quantity: e.quantity,
  unit: e.unit,
  grams: e.grams,
  kcal: e.macros.kcal,
  proteinG: e.macros.proteinG,
  carbsG: e.macros.carbsG,
  fatG: e.macros.fatG,
  fibreG: e.macros.fibreG,
  isEstimate: e.isEstimate,
  loggedAt: now,
});

/** Log one food / recipe / custom entry. Idempotent by client-generated `id`. */
export async function logFood(ctx: Ctx, input: LogFoodInput): Promise<{ id: string; mealId: string }> {
  const data = logFoodSchema.parse(input);
  const existing = await db.mealEntry.findUnique({ where: { id: data.id }, select: { userId: true, mealId: true } });
  if (existing) {
    if (existing.userId !== ctx.userId) throw new NotFoundError("Entry");
    return { id: data.id, mealId: existing.mealId };
  }
  const [built] = await buildEntries(ctx.userId, [data]);
  if (!built) throw new InvalidInputError("Nothing to log.");
  const now = new Date();
  const mealId = await db.$transaction(async (tx) => {
    const id = await ensureMeal(tx, ctx.userId, data.localDate, data.mealType, now);
    await tx.mealEntry.createMany({ data: [entryData(ctx.userId, id, data.id, built, now)], skipDuplicates: true });
    return id;
  }, TX_OPTS);
  return { id: data.id, mealId };
}

async function loadEntry(userId: string, id: string, baseVersion?: number) {
  const entry = await db.mealEntry.findFirst({
    where: { id, userId, deletedAt: null },
    include: { food: { include: foodInclude(userId) } },
  });
  if (!entry) throw new NotFoundError("Entry");
  if (baseVersion !== undefined && entry.version !== baseVersion) throw new ConflictError("MealEntry", id, entry.version);
  return entry;
}

/** Change quantity / unit / serving. The stored snapshot is scaled proportionally, never re-read from the food. */
export async function updateEntryQuantity(ctx: Ctx, input: UpdateEntryQuantityInput) {
  const data = updateEntryQuantitySchema.parse(input);
  const entry = await loadEntry(ctx.userId, data.id, data.baseVersion);
  const unit = data.unit ?? entry.unit;
  const servingId = data.servingId !== undefined ? data.servingId : entry.servingId;
  const grams = entry.food
    ? gramsForFood(entry.food, { quantity: data.quantity, unit, servingId })
    : null;
  if (entry.recipeId && unit !== "serving") throw new InvalidInputError("Recipes are logged in servings.");
  const next = rescaleEntry(
    { kcal: entry.kcal, proteinG: entry.proteinG, carbsG: entry.carbsG, fatG: entry.fatG, fibreG: entry.fibreG, quantity: entry.quantity, grams: entry.grams },
    { quantity: data.quantity, grams },
  );
  return db.$transaction(async (tx) => {
    const res = await tx.mealEntry.updateMany({
      where: { id: data.id, userId: ctx.userId, version: data.baseVersion, deletedAt: null },
      data: {
        quantity: next.quantity,
        unit,
        servingId: unit === "serving" ? servingId : null,
        grams: next.grams,
        kcal: next.kcal,
        proteinG: next.proteinG,
        carbsG: next.carbsG,
        fatG: next.fatG,
        fibreG: next.fibreG,
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("MealEntry", data.id, data.baseVersion + 1);
    const after = await tx.mealEntry.findFirstOrThrow({ where: { id: data.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: "meal_entry", entityId: data.id, action: "update", before: { ...entry, food: undefined }, after, actor: "user" });
    return after;
  }, TX_OPTS);
}

/** Soft delete; `restoreEntry` undoes it. */
export async function deleteEntry(ctx: Ctx, input: DeleteEntryInput): Promise<{ id: string; version: number }> {
  const { id, baseVersion } = deleteEntrySchema.parse(input);
  const entry = await loadEntry(ctx.userId, id, baseVersion);
  await db.$transaction(async (tx) => {
    const res = await tx.mealEntry.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("MealEntry", id, baseVersion + 1);
    await writeAudit(tx, { userId: ctx.userId, entity: "meal_entry", entityId: id, action: "delete", before: { ...entry, food: undefined }, actor: "user" });
  }, TX_OPTS);
  return { id, version: baseVersion + 1 };
}

export async function restoreEntry(ctx: Ctx, input: RestoreEntryInput): Promise<{ id: string }> {
  const { id } = restoreEntrySchema.parse(input);
  await db.$transaction(async (tx) => {
    const res = await tx.mealEntry.updateMany({
      where: { id, userId: ctx.userId, deletedAt: { not: null } },
      data: { deletedAt: null, version: { increment: 1 } },
    });
    if (res.count === 0) {
      const live = await tx.mealEntry.findFirst({ where: { id, userId: ctx.userId, deletedAt: null }, select: { id: true } });
      if (!live) throw new NotFoundError("Entry"); // already restored is fine (idempotent)
      return;
    }
    await writeAudit(tx, { userId: ctx.userId, entity: "meal_entry", entityId: id, action: "restore", actor: "user" });
  }, TX_OPTS);
  return { id };
}

export async function logSavedMeal(ctx: Ctx, input: LogSavedMealInput): Promise<{ mealId: string; count: number }> {
  const data = logSavedMealSchema.parse(input);
  const saved = await db.savedMeal.findFirst({
    where: { id: data.savedMealId, userId: ctx.userId, deletedAt: null },
    include: { items: { orderBy: { order: "asc" } } },
  });
  if (!saved) throw new NotFoundError("Saved meal");
  const built = await buildEntries(ctx.userId, saved.items);
  const now = new Date();
  const mealId = await db.$transaction(async (tx) => {
    const id = await ensureMeal(tx, ctx.userId, data.localDate, data.mealType, now);
    await tx.mealEntry.createMany({
      data: built.map((e, i) => entryData(ctx.userId, id, deriveId(data.idPrefix, i), e, now)),
      skipDuplicates: true,
    });
    return id;
  }, TX_OPTS);
  return { mealId, count: built.length };
}

/** Save one reviewed meal at its reported time. The reviewer supplies a stable id for its food entries. */
export async function logReviewedMeal(ctx: Ctx, input: {
  id: string; date: string; type: MealType; at: Date;
  food: { name: string; kcal: number; proteinG: number; carbsG: number; fatG: number }[];
}): Promise<{ mealId: string }> {
  const entries = input.food.map((custom, index) => logFoodSchema.parse({
    id: deriveId(input.id, index), localDate: input.date, mealType: input.type,
    custom, quantity: 1, unit: "serving",
  }));
  const built = await buildEntries(ctx.userId, entries);
  return db.$transaction(async (tx) => {
    const existing = await tx.mealEntry.findFirst({
      where: { id: entries[0]!.id, userId: ctx.userId }, select: { mealId: true },
    });
    if (existing) return existing;
    const mealId = await ensureMeal(tx, ctx.userId, input.date, input.type, input.at);
    await tx.mealEntry.createMany({
      data: built.map((row, index) => entryData(ctx.userId, mealId, entries[index]!.id, row, input.at)),
      skipDuplicates: true,
    });
    const saved = await tx.mealEntry.findFirst({
      where: { id: entries[0]!.id, userId: ctx.userId, mealId }, select: { mealId: true },
    });
    if (!saved) throw new NotFoundError("Meal entry");
    return saved;
  }, TX_OPTS);
}

/** "Repeat yesterday's lunch": copies the source entries (snapshots as logged) into the target meal. */
export async function copyMeal(ctx: Ctx, input: CopyMealInput): Promise<{ mealId: string; count: number }> {
  const data = copyMealSchema.parse(input);
  if (data.fromDate === data.toDate && data.fromType === data.toType) {
    throw new InvalidInputError("Pick a different meal to copy into.");
  }
  const entries = await db.mealEntry.findMany({
    where: {
      userId: ctx.userId,
      deletedAt: null,
      meal: { userId: ctx.userId, localDate: toDbDate(data.fromDate), type: data.fromType, deletedAt: null },
    },
    orderBy: { loggedAt: "asc" },
  });
  if (entries.length === 0) throw new InvalidInputError("There is nothing logged to copy.");
  const now = new Date();
  const mealId = await db.$transaction(async (tx) => {
    const id = await ensureMeal(tx, ctx.userId, data.toDate, data.toType, now);
    await tx.mealEntry.createMany({
      data: entries.map((e, i) => ({
        id: deriveId(data.idPrefix, i),
        userId: ctx.userId,
        mealId: id,
        foodId: e.foodId,
        recipeId: e.recipeId,
        servingId: e.servingId,
        customName: e.customName,
        quantity: e.quantity,
        unit: e.unit,
        grams: e.grams,
        kcal: e.kcal,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
        fibreG: e.fibreG,
        isEstimate: e.isEstimate,
        loggedAt: now,
      })),
      skipDuplicates: true,
    });
    return id;
  }, TX_OPTS);
  return { mealId, count: entries.length };
}
