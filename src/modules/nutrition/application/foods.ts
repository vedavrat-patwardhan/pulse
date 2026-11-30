import { uuidv7 } from "uuidv7";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { rankFood } from "../domain/nutrition";
import { canonicalTokens, haystackHasToken, tokenVariants } from "../domain/search-terms";
import {
  favouriteIds,
  foodInclude,
  likePattern,
  requireVisibleFood,
  toFoodView,
  visibleFoodWhere,
} from "../infrastructure/nutrition-repository";
import {
  createCustomFoodSchema,
  deleteByVersionSchema,
  limitSchema,
  searchFoodsSchema,
  toggleFavouriteSchema,
  updateCustomFoodSchema,
  type CreateCustomFoodInput,
  type DeleteByVersionInput,
  type LimitInput,
  type SearchFoodsInput,
  type ToggleFavouriteInput,
  type UpdateCustomFoodInput,
} from "../schemas";
import type { FoodView } from "../types";

/** Exactly one default serving: the first flagged one, else the first. */
function normaliseServings<T extends { isDefault: boolean }>(servings: T[]): T[] {
  const idx = Math.max(0, servings.findIndex((s) => s.isDefault));
  return servings.map((s, i) => ({ ...s, isDefault: i === idx }));
}

const HAYSTACK = Prisma.sql`lower(name || ' ' || coalesce(array_to_string(aliases, ' '), ''))`;
const tokenMatch = (token: string) =>
  Prisma.sql`${HAYSTACK} ILIKE ANY(${tokenVariants(token).map(likePattern)}::text[])`;

/**
 * App foods + the user's own. The query is normalised to canonical tokens (spelling variants, filler words);
 * a food matches when every token is in its name/aliases, else (fallback) when any token is, best first.
 * Own, favourite and recently logged foods rank higher.
 */
export async function searchFoods(ctx: Ctx, input: SearchFoodsInput): Promise<FoodView[]> {
  const { q, limit } = searchFoodsSchema.parse(input);
  if (!q) return [];
  const tokens = canonicalTokens(q);
  if (tokens.length === 0) return [];
  const scope = Prisma.sql`deleted_at IS NULL AND (user_id IS NULL OR user_id = ${ctx.userId}::uuid)`;
  let hits = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM food_item
    WHERE ${scope} AND ${Prisma.join(tokens.map(tokenMatch), " AND ")}
    LIMIT 200`;
  if (hits.length === 0 && tokens.length > 1) {
    hits = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM food_item
      WHERE ${scope} AND (${Prisma.join(tokens.map(tokenMatch), " OR ")})
      LIMIT 200`;
  }
  if (hits.length === 0) return [];
  const ids = hits.map((h) => h.id);
  const [rows, favs, recent] = await Promise.all([
    db.foodItem.findMany({ where: { id: { in: ids }, ...visibleFoodWhere(ctx.userId) }, include: foodInclude(ctx.userId) }),
    favouriteIds(db, ctx.userId, ids),
    db.mealEntry.groupBy({
      by: ["foodId"],
      where: { userId: ctx.userId, deletedAt: null, foodId: { in: ids } },
      _count: { _all: true },
    }),
  ]);
  const counts = new Map(recent.map((r) => [r.foodId, r._count._all]));
  return rows
    .map((row) => {
      const boost = (row.userId === ctx.userId ? 15 : 0) + (favs.has(row.id) ? 10 : 0) + Math.min(counts.get(row.id) ?? 0, 5) * 2;
      const rank = (query: string) =>
        rankFood(
          { name: row.name, aliases: row.aliases, isOwn: row.userId === ctx.userId, isFavourite: favs.has(row.id), recentCount: counts.get(row.id) ?? 0 },
          query,
        );
      const hay = `${row.name} ${row.aliases.join(" ")}`.toLowerCase();
      const matched = tokens.filter((t) => haystackHasToken(hay, t)).length;
      // Phrase ranking (exact/prefix) wins; otherwise score by how many tokens matched (all = 20).
      const phrase = Math.max(rank(q), rank(tokens.join(" ")));
      const byTokens = matched === 0 ? -1 : (matched === tokens.length ? 20 : matched * 5) + boost;
      return { view: toFoodView(row, ctx.userId, favs), score: Math.max(phrase, byTokens) };
    })
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score || a.view.name.localeCompare(b.view.name))
    .slice(0, limit)
    .map((r) => r.view);
}

/** Foods the user logged most recently (distinct), newest first. */
export async function recentFoods(ctx: Ctx, input: LimitInput = {}): Promise<FoodView[]> {
  const { limit } = limitSchema.parse(input);
  const recent = await db.mealEntry.groupBy({
    by: ["foodId"],
    where: { userId: ctx.userId, deletedAt: null, foodId: { not: null } },
    _max: { loggedAt: true },
    orderBy: { _max: { loggedAt: "desc" } },
    take: limit * 2,
  });
  const ids = recent.map((r) => r.foodId).filter((x): x is string => x !== null);
  if (ids.length === 0) return [];
  const [rows, favs] = await Promise.all([
    db.foodItem.findMany({ where: { id: { in: ids }, ...visibleFoodWhere(ctx.userId) }, include: foodInclude(ctx.userId) }),
    favouriteIds(db, ctx.userId, ids),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .slice(0, limit)
    .map((r) => toFoodView(r, ctx.userId, favs));
}

export async function listFavourites(ctx: Ctx): Promise<FoodView[]> {
  const favs = await db.foodFavourite.findMany({
    where: { userId: ctx.userId, food: visibleFoodWhere(ctx.userId) },
    orderBy: { createdAt: "desc" },
    include: { food: { include: foodInclude(ctx.userId) } },
  });
  const set = new Set(favs.map((f) => f.foodId));
  return favs.map((f) => toFoodView(f.food, ctx.userId, set));
}

/** Add/remove a favourite (omit `favourite` to flip). Works on app foods and own foods. */
export async function toggleFavourite(ctx: Ctx, input: ToggleFavouriteInput): Promise<{ foodId: string; isFavourite: boolean }> {
  const { foodId, favourite } = toggleFavouriteSchema.parse(input);
  await requireVisibleFood(db, ctx.userId, foodId);
  const existing = await db.foodFavourite.findUnique({ where: { userId_foodId: { userId: ctx.userId, foodId } } });
  const want = favourite ?? !existing;
  if (want && !existing) {
    await db.foodFavourite.createMany({ data: [{ userId: ctx.userId, foodId }], skipDuplicates: true });
  } else if (!want && existing) {
    await db.foodFavourite.deleteMany({ where: { userId: ctx.userId, foodId } });
  }
  return { foodId, isFavourite: want };
}

/** Foods by id (app or own), e.g. to edit a recipe's ingredients. */
export async function foodsByIds(ctx: Ctx, ids: string[]): Promise<FoodView[]> {
  const unique = [...new Set(ids)].slice(0, 60);
  if (unique.length === 0) return [];
  const [rows, favs] = await Promise.all([
    db.foodItem.findMany({ where: { id: { in: unique }, deletedAt: null, OR: [{ userId: null }, { userId: ctx.userId }] }, include: foodInclude(ctx.userId) }),
    favouriteIds(db, ctx.userId, unique),
  ]);
  return rows.map((r) => toFoodView(r, ctx.userId, favs));
}

export async function listCustomFoods(ctx: Ctx): Promise<FoodView[]> {
  const [rows, favs] = await Promise.all([
    db.foodItem.findMany({
      where: { userId: ctx.userId, deletedAt: null },
      orderBy: { name: "asc" },
      include: foodInclude(ctx.userId),
    }),
    favouriteIds(db, ctx.userId),
  ]);
  return rows.map((r) => toFoodView(r, ctx.userId, favs));
}

export async function createCustomFood(ctx: Ctx, input: CreateCustomFoodInput): Promise<FoodView> {
  const data = createCustomFoodSchema.parse(input);
  const existing = await db.foodItem.findUnique({ where: { id: data.id }, include: foodInclude(ctx.userId) });
  if (existing) {
    if (existing.userId !== ctx.userId) throw new NotFoundError("Food");
    return toFoodView(existing, ctx.userId, await favouriteIds(db, ctx.userId, [existing.id]));
  }
  const servings = normaliseServings(data.servings);
  await db.$transaction(async (tx) => {
    await tx.foodItem.create({
      data: {
        id: data.id,
        userId: ctx.userId,
        name: data.name,
        aliases: data.aliases,
        brand: data.brand ?? null,
        basis: data.basis,
        kcal: data.kcal,
        proteinG: data.proteinG,
        carbsG: data.carbsG,
        fatG: data.fatG,
        fibreG: data.fibreG ?? null,
        gramsPerPiece: data.gramsPerPiece ?? null,
        dataQuality: data.dataQuality,
        source: "user",
        notes: data.notes ?? null,
      },
    });
    if (servings.length) {
      await tx.foodServing.createMany({
        data: servings.map((s) => ({
          id: s.id ?? uuidv7(),
          foodId: data.id,
          userId: ctx.userId,
          label: s.label,
          grams: s.grams,
          isDefault: s.isDefault,
        })),
      });
    }
  });
  return toFoodView(await requireVisibleFood(db, ctx.userId, data.id), ctx.userId, new Set());
}

async function loadOwnFood(userId: string, id: string, baseVersion: number) {
  const row = await db.foodItem.findFirst({ where: { id, userId, deletedAt: null }, include: foodInclude(userId) });
  if (!row) throw new NotFoundError("Food");
  if (row.version !== baseVersion) throw new ConflictError("FoodItem", id, row.version);
  return row;
}

/** Updates a custom food and replaces its serving list. Existing logged entries keep their snapshots. */
export async function updateCustomFood(ctx: Ctx, input: UpdateCustomFoodInput): Promise<FoodView> {
  const data = updateCustomFoodSchema.parse(input);
  const before = await loadOwnFood(ctx.userId, data.id, data.baseVersion);
  const servings = normaliseServings(data.servings);
  await db.$transaction(async (tx) => {
    const res = await tx.foodItem.updateMany({
      where: { id: data.id, userId: ctx.userId, version: data.baseVersion, deletedAt: null },
      data: {
        name: data.name,
        aliases: data.aliases,
        brand: data.brand ?? null,
        basis: data.basis,
        kcal: data.kcal,
        proteinG: data.proteinG,
        carbsG: data.carbsG,
        fatG: data.fatG,
        fibreG: data.fibreG ?? null,
        gramsPerPiece: data.gramsPerPiece ?? null,
        dataQuality: data.dataQuality,
        notes: data.notes ?? null,
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("FoodItem", data.id, data.baseVersion + 1);
    const keep = servings.map((s) => s.id).filter((x): x is string => Boolean(x));
    await tx.foodServing.deleteMany({ where: { foodId: data.id, userId: ctx.userId, id: { notIn: keep } } });
    for (const s of servings) {
      if (s.id) {
        await tx.foodServing.updateMany({
          where: { id: s.id, foodId: data.id, userId: ctx.userId },
          data: { label: s.label, grams: s.grams, isDefault: s.isDefault },
        });
      } else {
        await tx.foodServing.create({
          data: { id: uuidv7(), foodId: data.id, userId: ctx.userId, label: s.label, grams: s.grams, isDefault: s.isDefault },
        });
      }
    }
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "food_item",
      entityId: data.id,
      action: "update",
      before: { ...before, servings: before.servings },
      after: data,
      actor: "user",
    });
  });
  return toFoodView(await requireVisibleFood(db, ctx.userId, data.id), ctx.userId, await favouriteIds(db, ctx.userId, [data.id]));
}

/** Soft delete (own foods only). Logged entries keep their snapshot macros. */
export async function deleteCustomFood(ctx: Ctx, input: DeleteByVersionInput): Promise<{ id: string }> {
  const { id, baseVersion } = deleteByVersionSchema.parse(input);
  const before = await loadOwnFood(ctx.userId, id, baseVersion);
  await db.$transaction(async (tx) => {
    const res = await tx.foodItem.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("FoodItem", id, baseVersion + 1);
    await tx.foodFavourite.deleteMany({ where: { foodId: id } });
    await writeAudit(tx, { userId: ctx.userId, entity: "food_item", entityId: id, action: "delete", before, actor: "user" });
  });
  return { id };
}
