import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** Every function takes `userId` and always filters on it. */
type Client = Prisma.TransactionClient;

export const findLatestConversation = (userId: string) =>
  db.assistantConversation.findFirst({ where: { userId }, orderBy: { lastMessageAt: "desc" } });

export const findConversation = (userId: string, id: string) =>
  db.assistantConversation.findFirst({ where: { id, userId } });

export const countMessages = (userId: string, conversationId: string) =>
  db.assistantMessage.count({ where: { userId, conversationId } });

export const listMessages = (userId: string, conversationId: string) =>
  db.assistantMessage.findMany({ where: { userId, conversationId }, orderBy: { seq: "asc" } });

export const listActions = (userId: string, conversationId: string) =>
  db.assistantAction.findMany({ where: { userId, conversationId }, orderBy: { createdAt: "asc" } });

export const findAction = (userId: string, id: string) => db.assistantAction.findFirst({ where: { id, userId } });

export const createConversation = (data: { id: string; userId: string; expiresAt: Date; lastMessageAt: Date }) =>
  db.assistantConversation.create({ data });

/** The highest stored seq (0 when there is none). */
export async function lastSeq(client: Client, userId: string, conversationId: string): Promise<number> {
  const row = await client.assistantMessage.aggregate({ where: { userId, conversationId }, _max: { seq: true } });
  return row._max.seq ?? 0;
}

/**
 * Atomic window counter in the shared RateLimitWindow table (same table the API tokens use).
 * Returns the count in the window including `by`.
 */
export async function bumpWindow(key: string, windowStart: Date, by: number): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limit_window ("key", window_start, "count")
    VALUES (${key}, ${windowStart}, ${by})
    ON CONFLICT ("key", window_start) DO UPDATE SET "count" = rate_limit_window."count" + ${by}
    RETURNING "count"`;
  const count = rows[0]?.count;
  if (count === undefined) throw new Error("Rate limit upsert returned no row.");
  return Number(count);
}

export async function findExpiredConversations(now: Date, take: number) {
  return db.assistantConversation.findMany({
    where: { expiresAt: { lt: now } },
    select: { id: true, files: { select: { anthropicFileId: true } } },
    orderBy: { expiresAt: "asc" },
    take,
  });
}

export const deleteConversations = (ids: string[]) => db.assistantConversation.deleteMany({ where: { id: { in: ids } } });

/** The count in a rate-limit window (0 when none exists yet). */
export async function countWindow(key: string, windowStart: Date): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`SELECT "count" FROM rate_limit_window WHERE "key" = ${key} AND window_start = ${windowStart}`;
  return Number(rows[0]?.count ?? 0);
}

/** Actions of a conversation the user undid after `since`, oldest first. */
export const listUndoneSince = (userId: string, conversationId: string, since: Date) =>
  db.assistantAction.findMany({ where: { userId, conversationId, undoneAt: { gt: since } }, orderBy: { undoneAt: "asc" }, select: { summary: true, undoneAt: true } });
