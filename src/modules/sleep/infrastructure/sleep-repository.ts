import type { Prisma } from "@/generated/prisma/client";
import { toDbDate } from "@/lib/local-date";

type Client = Prisma.TransactionClient;

/** Every query filters on userId. Soft-deleted rows are excluded unless `includeDeleted`. */
export function findByWakeDate(client: Client, userId: string, wakeDate: string, includeDeleted = false) {
  return client.sleepLog.findFirst({
    where: { userId, wakeDate: toDbDate(wakeDate), ...(includeDeleted ? {} : { deletedAt: null }) },
  });
}

export function findById(client: Client, userId: string, id: string) {
  return client.sleepLog.findFirst({ where: { id, userId, deletedAt: null } });
}

export function listRange(client: Client, userId: string, from: string, to: string) {
  return client.sleepLog.findMany({
    where: { userId, deletedAt: null, wakeDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: { wakeDate: "asc" },
  });
}

export function findSleepSettings(client: Client, userId: string) {
  return client.userSettings.findUnique({
    where: { userId },
    select: { sleepTargetMinMin: true, sleepTargetMaxMin: true, bedMinute: true, wakeMinute: true },
  });
}
