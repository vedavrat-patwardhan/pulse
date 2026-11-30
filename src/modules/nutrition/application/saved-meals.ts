import { uuidv7 } from "uuidv7";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { sumMacros } from "../domain/nutrition";
import {
  createSavedMealSchema,
  deleteByVersionSchema,
  renameSavedMealSchema,
  saveMealAsSchema,
  updateSavedMealSchema,
  type CreateSavedMealInput,
  type DeleteByVersionInput,
  type RenameSavedMealInput,
  type SaveMealAsInput,
  type UpdateSavedMealInput,
} from "../schemas";
import type { SavedMealView } from "../types";
import { buildEntries } from "./entries";

const include = { items: { orderBy: { order: "asc" as const } } };
type Row = NonNullable<Awaited<ReturnType<typeof loadRow>>>;

async function loadRow(userId: string, id: string) {
  return db.savedMeal.findFirst({ where: { id, userId, deletedAt: null }, include });
}

async function toViews(userId: string, rows: Row[]): Promise<SavedMealView[]> {
  const all = rows.flatMap((r) => r.items);
  const built = await buildEntries(userId, all);
  let cursor = 0;
  return rows.map((r) => {
    const mine = built.slice(cursor, cursor + r.items.length);
    cursor += r.items.length;
    return {
      id: r.id,
      name: r.name,
      mealType: r.mealType,
      version: r.version,
      macros: sumMacros(mine.map((b) => b.macros)),
      isEstimate: mine.some((b) => b.isEstimate),
      items: r.items.map((it, i) => ({
        id: it.id,
        foodId: it.foodId,
        recipeId: it.recipeId,
        name: mine[i]?.name ?? "",
        servingId: it.servingId,
        quantity: it.quantity,
        unit: it.unit,
      })),
    };
  });
}

export async function listSavedMeals(ctx: Ctx): Promise<SavedMealView[]> {
  const rows = await db.savedMeal.findMany({
    where: { userId: ctx.userId, deletedAt: null },
    orderBy: { name: "asc" },
    include,
  });
  return toViews(ctx.userId, rows);
}

async function getSavedMeal(ctx: Ctx, id: string): Promise<SavedMealView> {
  const row = await loadRow(ctx.userId, id);
  if (!row) throw new NotFoundError("Saved meal");
  return (await toViews(ctx.userId, [row]))[0]!;
}

type ItemInput = CreateSavedMealInput["items"];

async function itemRows(userId: string, savedMealId: string, items: ItemInput) {
  // Validates visibility and that servings belong to their foods (throws otherwise).
  const built = await buildEntries(userId, items);
  return built.map((b, order) => ({
    id: uuidv7(),
    userId,
    savedMealId,
    foodId: b.foodId,
    recipeId: b.recipeId,
    servingId: b.servingId,
    quantity: b.quantity,
    unit: b.unit,
    grams: b.grams,
    order,
  }));
}

export async function createSavedMeal(ctx: Ctx, input: CreateSavedMealInput): Promise<SavedMealView> {
  const data = createSavedMealSchema.parse(input);
  const existing = await db.savedMeal.findUnique({ where: { id: data.id }, select: { userId: true } });
  if (existing) {
    if (existing.userId !== ctx.userId) throw new NotFoundError("Saved meal");
    return getSavedMeal(ctx, data.id);
  }
  const rows = await itemRows(ctx.userId, data.id, data.items);
  await db.$transaction(async (tx) => {
    await tx.savedMeal.create({
      data: { id: data.id, userId: ctx.userId, name: data.name, mealType: data.mealType ?? null, notes: data.notes ?? null },
    });
    await tx.savedMealItem.createMany({ data: rows });
  });
  return getSavedMeal(ctx, data.id);
}

export async function updateSavedMeal(ctx: Ctx, input: UpdateSavedMealInput): Promise<SavedMealView> {
  const data = updateSavedMealSchema.parse(input);
  const before = await loadRow(ctx.userId, data.id);
  if (!before) throw new NotFoundError("Saved meal");
  if (before.version !== data.baseVersion) throw new ConflictError("SavedMeal", data.id, before.version);
  const rows = await itemRows(ctx.userId, data.id, data.items);
  await db.$transaction(async (tx) => {
    const res = await tx.savedMeal.updateMany({
      where: { id: data.id, userId: ctx.userId, version: data.baseVersion, deletedAt: null },
      data: { name: data.name, mealType: data.mealType ?? null, notes: data.notes ?? null, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("SavedMeal", data.id, data.baseVersion + 1);
    await tx.savedMealItem.deleteMany({ where: { savedMealId: data.id, userId: ctx.userId } });
    await tx.savedMealItem.createMany({ data: rows });
    await writeAudit(tx, { userId: ctx.userId, entity: "saved_meal", entityId: data.id, action: "update", before, after: data, actor: "user" });
  });
  return getSavedMeal(ctx, data.id);
}

export async function renameSavedMeal(ctx: Ctx, input: RenameSavedMealInput): Promise<SavedMealView> {
  const data = renameSavedMealSchema.parse(input);
  const res = await db.savedMeal.updateMany({
    where: { id: data.id, userId: ctx.userId, version: data.baseVersion, deletedAt: null },
    data: { name: data.name, version: { increment: 1 } },
  });
  if (res.count === 0) {
    const cur = await loadRow(ctx.userId, data.id);
    if (!cur) throw new NotFoundError("Saved meal");
    throw new ConflictError("SavedMeal", data.id, cur.version);
  }
  return getSavedMeal(ctx, data.id);
}

export async function deleteSavedMeal(ctx: Ctx, input: DeleteByVersionInput): Promise<{ id: string }> {
  const { id, baseVersion } = deleteByVersionSchema.parse(input);
  const before = await loadRow(ctx.userId, id);
  if (!before) throw new NotFoundError("Saved meal");
  if (before.version !== baseVersion) throw new ConflictError("SavedMeal", id, before.version);
  await db.$transaction(async (tx) => {
    const res = await tx.savedMeal.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("SavedMeal", id, baseVersion + 1);
    await writeAudit(tx, { userId: ctx.userId, entity: "saved_meal", entityId: id, action: "delete", before, actor: "user" });
  });
  return { id };
}

/** "Save this meal as…": bundles the meal's food and recipe entries (custom one-off entries cannot be saved). */
export async function saveMealAs(ctx: Ctx, input: SaveMealAsInput): Promise<SavedMealView> {
  const data = saveMealAsSchema.parse(input);
  const existing = await db.savedMeal.findUnique({ where: { id: data.id }, select: { userId: true } });
  if (existing) {
    if (existing.userId !== ctx.userId) throw new NotFoundError("Saved meal");
    return getSavedMeal(ctx, data.id);
  }
  const meal = await db.meal.findFirst({
    where: { id: data.mealId, userId: ctx.userId, deletedAt: null },
    include: { entries: { where: { deletedAt: null }, orderBy: { loggedAt: "asc" } } },
  });
  if (!meal) throw new NotFoundError("Meal");
  const items = meal.entries
    .filter((e) => e.foodId || e.recipeId)
    .map((e) => ({
      foodId: e.foodId,
      recipeId: e.recipeId,
      servingId: e.servingId,
      quantity: e.quantity,
      unit: e.unit,
    }));
  if (items.length === 0) throw new InvalidInputError("This meal has no foods or recipes to save.");
  return createSavedMeal(ctx, { id: data.id, name: data.name, mealType: meal.type, items });
}
