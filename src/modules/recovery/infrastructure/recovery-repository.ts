import type { Prisma } from "@/generated/prisma/client";
import { toDbDate } from "@/lib/local-date";

type Client = Prisma.TransactionClient;

export function findCheckIn(client: Client, userId: string, localDate: string, includeDeleted = false) {
  return client.dailyCheckIn.findFirst({
    where: { userId, localDate: toDbDate(localDate), ...(includeDeleted ? {} : { deletedAt: null }) },
  });
}

export function listCheckIns(client: Client, userId: string, from: string, to: string) {
  return client.dailyCheckIn.findMany({
    where: { userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: { localDate: "asc" },
  });
}

export function findPain(client: Client, userId: string, id: string) {
  return client.painLog.findFirst({ where: { id, userId, deletedAt: null } });
}

export function findPainAnyState(client: Client, userId: string, id: string) {
  return client.painLog.findFirst({ where: { id, userId } });
}

export function listPainRows(
  client: Client,
  userId: string,
  opts: { from?: Date; to?: Date; includeResolved?: boolean; limit?: number },
) {
  return client.painLog.findMany({
    where: {
      userId,
      deletedAt: null,
      ...(opts.includeResolved === false ? { resolvedAt: null } : {}),
      ...(opts.from || opts.to ? { occurredAt: { ...(opts.from ? { gte: opts.from } : {}), ...(opts.to ? { lt: opts.to } : {}) } } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: opts.limit ?? 100,
    include: { trainingSession: { select: { id: true, kind: true, localDate: true } } },
  });
}
