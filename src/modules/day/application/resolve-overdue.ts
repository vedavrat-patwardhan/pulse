import type { Prisma } from "@/generated/prisma/client";
import { resolveAt } from "@/lib/at";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { localDayBounds } from "@/lib/time";
import { resolveOverdueTransition } from "../domain/overdue";
import { resolveOverdueSchema, type ResolveOverdueInput } from "../schemas";
import { eventData, updateWithVersion } from "./activities";

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 } as const;

/**
 * Catch-up: marks several earlier activities of one day done or skipped in a single transaction
 * (all or nothing). Every change goes through the status state machine and appends the usual
 * event, tagged `catchUp` so it can be told apart from a live completion.
 */
export async function resolveOverdue(ctx: Ctx, rawInput: ResolveOverdueInput) {
  const { localDate, items, at } = resolveOverdueSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const now = resolveAt(at);
    const dayStart = localDayBounds(localDate, ctx.tz).start;
    const rows = await tx.plannedActivity.findMany({
      where: { userId: ctx.userId, id: { in: items.map((i) => i.id) }, deletedAt: null },
      include: { dailyPlan: { select: { localDate: true } } },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const planDate = toDbDate(localDate).getTime();

    const events: Prisma.ActivityEventCreateManyInput[] = [];
    let done = 0;
    let skipped = 0;
    for (const item of items) {
      const activity = byId.get(item.id);
      if (!activity || activity.dailyPlan.localDate.getTime() !== planDate) throw new NotFoundError("PlannedActivity");
      if (activity.version !== item.baseVersion) throw new ConflictError("PlannedActivity", item.id, activity.version);

      const result = resolveOverdueTransition(item.action, activity, { now, dayStart });
      await updateWithVersion(tx, ctx.userId, activity, result.patch);
      events.push(eventData(ctx.userId, activity.id, result.event, { payload: { catchUp: true } }));
      if (item.action === "done") done += 1;
      else skipped += 1;
    }
    await tx.activityEvent.createMany({ data: events });
    return { done, skipped };
  }, TX_OPTIONS);
}
