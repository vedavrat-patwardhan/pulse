import { db } from "@/lib/db";

/** Atomically counts one request in a fixed window and returns the count including it. */
export async function incrementWindow(key: string, windowStart: Date): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limit_window ("key", window_start, "count")
    VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT ("key", window_start) DO UPDATE SET "count" = rate_limit_window."count" + 1
    RETURNING "count"`;
  const count = rows[0]?.count;
  if (count === undefined) throw new Error("Rate limit upsert returned no row.");
  return Number(count);
}

export const deleteWindowsBefore = (before: Date) => db.rateLimitWindow.deleteMany({ where: { windowStart: { lt: before } } });

export const insertAccessLog = (data: { userId: string; tokenId: string; route: string; status: number; ipHash: string | null }) =>
  db.apiAccessLog.create({ data });

export const deleteAccessLogsBefore = (before: Date) => db.apiAccessLog.deleteMany({ where: { at: { lt: before } } });
