import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { addDays, fromDbDate, toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import {
  logWaterSchema,
  undoWaterSchema,
  waterHistorySchema,
  type LogWaterInput,
  type UndoWaterInput,
  type WaterHistoryInput,
} from "../schemas";
import type { WaterHistoryDay, WaterLogView } from "../types";

const toView = (r: { id: string; amountMl: number; loggedAt: Date }): WaterLogView => ({
  id: r.id,
  amountMl: r.amountMl,
  loggedAt: r.loggedAt.toISOString(),
});

/** Append a water log (1-3000 ml). localDate is derived from the instant in the user's timezone. Idempotent by id. */
export async function logWater(ctx: Ctx, input: LogWaterInput): Promise<WaterLogView & { localDate: string }> {
  const data = logWaterSchema.parse(input);
  const existing = await db.waterLog.findUnique({ where: { id: data.id } });
  if (existing) {
    if (existing.userId !== ctx.userId) throw new NotFoundError("Water log");
    return { ...toView(existing), localDate: fromDbDate(existing.localDate) };
  }
  const at = data.at ?? new Date();
  const localDate = todayIn(ctx.tz, at);
  await db.waterLog.createMany({
    data: [{ id: data.id, userId: ctx.userId, amountMl: data.amountMl, loggedAt: at, localDate: toDbDate(localDate) }],
    skipDuplicates: true,
  });
  return { id: data.id, amountMl: data.amountMl, loggedAt: at.toISOString(), localDate };
}

/** Undo = soft delete. Idempotent. */
export async function undoWater(ctx: Ctx, input: UndoWaterInput): Promise<{ id: string }> {
  const { id } = undoWaterSchema.parse(input);
  const res = await db.waterLog.updateMany({
    where: { id, userId: ctx.userId, deletedAt: null },
    data: { deletedAt: new Date(), version: { increment: 1 } },
  });
  if (res.count === 0) {
    const any = await db.waterLog.findFirst({ where: { id, userId: ctx.userId }, select: { id: true } });
    if (!any) throw new NotFoundError("Water log");
  }
  return { id };
}

/** Live logs of one local day, oldest first. */
export async function getWaterLogs(ctx: Ctx, localDate: string): Promise<WaterLogView[]> {
  const rows = await db.waterLog.findMany({
    where: { userId: ctx.userId, localDate: toDbDate(localDate), deletedAt: null },
    orderBy: { loggedAt: "asc" },
    select: { id: true, amountMl: true, loggedAt: true },
  });
  return rows.map(toView);
}

/** Daily totals for the last `days` days ending today. Days without logs are null (missing is not zero). */
export async function getWaterHistory(ctx: Ctx, input: WaterHistoryInput = {}): Promise<WaterHistoryDay[]> {
  const { days } = waterHistorySchema.parse(input);
  const today = todayIn(ctx.tz);
  const first = addDays(today, -(days - 1));
  const groups = await db.waterLog.groupBy({
    by: ["localDate"],
    where: { userId: ctx.userId, deletedAt: null, localDate: { gte: toDbDate(first), lte: toDbDate(today) } },
    _sum: { amountMl: true },
  });
  const byDate = new Map(groups.map((g) => [fromDbDate(g.localDate), g._sum.amountMl ?? null]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(first, i);
    return { date, totalMl: byDate.get(date) ?? null };
  });
}
