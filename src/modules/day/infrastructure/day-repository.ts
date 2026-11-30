import type { Prisma } from "@/generated/prisma/client";
import { toDbDate } from "@/lib/local-date";

/** Every function takes `userId` and always filters on it; soft-deleted rows are excluded. */
type Client = Prisma.TransactionClient;

export function findPlanByDate(client: Client, userId: string, localDate: string) {
  return client.dailyPlan.findFirst({ where: { userId, localDate: toDbDate(localDate) } });
}

export function listActivities(client: Client, userId: string, dailyPlanId: string) {
  return client.plannedActivity.findMany({
    where: { userId, dailyPlanId, deletedAt: null },
    orderBy: [{ plannedStartMinute: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
  });
}

export function findActivity(client: Client, userId: string, id: string) {
  return client.plannedActivity.findFirst({
    where: { id, userId, deletedAt: null },
    include: { dailyPlan: { select: { localDate: true } } },
  });
}

export type LoadedActivity = NonNullable<Awaited<ReturnType<typeof findActivity>>>;

export async function lastPausedAt(client: Client, userId: string, activityId: string): Promise<Date | null> {
  const event = await client.activityEvent.findFirst({
    where: { userId, activityId, type: "paused" },
    orderBy: { at: "desc" },
    select: { at: true },
  });
  return event?.at ?? null;
}
