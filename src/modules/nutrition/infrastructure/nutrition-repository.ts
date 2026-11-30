import type { Prisma } from "@/generated/prisma/client";
import { NotFoundError } from "@/lib/errors";
import type { ServingView, FoodView } from "../types";

type Tx = Prisma.TransactionClient;

/** Servings visible to the caller: app servings (user_id NULL) or their own, never another user's. */
export const foodInclude = (userId: string) =>
  ({
    servings: {
      where: { OR: [{ userId: null }, { userId }] },
      orderBy: [{ isDefault: "desc" }, { grams: "asc" }],
    },
  }) satisfies Prisma.FoodItemInclude;

export type FoodRow = Prisma.FoodItemGetPayload<{ include: ReturnType<typeof foodInclude> }>;

/** App foods (user_id NULL) or the user's own; never someone else's. */
export const visibleFoodWhere = (userId: string): Prisma.FoodItemWhereInput => ({
  deletedAt: null,
  OR: [{ userId: null }, { userId }],
});

export function toFoodView(row: FoodRow, userId: string, favourites: ReadonlySet<string>): FoodView {
  return {
    id: row.id,
    name: row.name,
    aliases: row.aliases,
    brand: row.brand,
    basis: row.basis,
    kcal: row.kcal,
    proteinG: row.proteinG,
    carbsG: row.carbsG,
    fatG: row.fatG,
    fibreG: row.fibreG,
    gramsPerPiece: row.gramsPerPiece,
    dataQuality: row.dataQuality,
    source: row.source,
    notes: row.notes,
    isOwn: row.userId === userId,
    isFavourite: favourites.has(row.id),
    version: row.version,
    servings: row.servings.map(
      (s): ServingView => ({ id: s.id, label: s.label, grams: s.grams, isDefault: s.isDefault }),
    ),
  };
}

export async function favouriteIds(tx: Tx, userId: string, foodIds?: string[]): Promise<Set<string>> {
  const rows = await tx.foodFavourite.findMany({
    where: { userId, ...(foodIds ? { foodId: { in: foodIds } } : {}) },
    select: { foodId: true },
  });
  return new Set(rows.map((r) => r.foodId));
}

export async function findVisibleFoods(tx: Tx, userId: string, ids: string[]): Promise<Map<string, FoodRow>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await tx.foodItem.findMany({
    where: { id: { in: unique }, ...visibleFoodWhere(userId) },
    include: foodInclude(userId),
  });
  return new Map(rows.map((r) => [r.id, r]));
}

export async function requireVisibleFood(tx: Tx, userId: string, id: string): Promise<FoodRow> {
  const row = (await findVisibleFoods(tx, userId, [id])).get(id);
  if (!row) throw new NotFoundError("Food");
  return row;
}

/** Escape LIKE wildcards in user input. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
