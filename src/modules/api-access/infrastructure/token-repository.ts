import type { ApiToken, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Db = Prisma.TransactionClient | typeof db;

export const listByUser = (c: Db, userId: string) =>
  c.apiToken.findMany({ where: { userId, NOT: { scopes: { has: "wear:pair" } } }, orderBy: { createdAt: "desc" } });

export const countActive = (c: Db, userId: string, now: Date) =>
  c.apiToken.count({
    where: { userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
  });

export const findOwn = (c: Db, userId: string, id: string) => c.apiToken.findFirst({ where: { id, userId } });

export const insert = (
  c: Db,
  data: { userId: string; name: string; prefix: string; tokenHash: string; scopes: string[]; expiresAt: Date | null; rotatedFromId?: string },
) => c.apiToken.create({ data });

/** Sets revokedAt once; returns how many rows changed (0 when already revoked or not the user's). */
export async function markRevoked(c: Db, userId: string, id: string, now: Date): Promise<number> {
  const res = await c.apiToken.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: now } });
  return res.count;
}

/** Token + owner timezone by hash, for authentication. */
export const findByHash = (tokenHash: string) =>
  db.apiToken.findUnique({
    where: { tokenHash },
    include: { user: { select: { settings: { select: { timezone: true } } } } },
  });

/** Records use at most once a minute, atomically (one conditional UPDATE, no read first). */
export async function touchLastUsed(id: string, now: Date): Promise<void> {
  await db.apiToken.updateMany({
    where: { id, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(now.getTime() - 60_000) } }] },
    data: { lastUsedAt: now },
  });
}

export type TokenRow = ApiToken;
