import { z } from "zod";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { durationMinutes, instantToLocalMinute, todayIn } from "@/lib/time";
import { ROUTINE_CATEGORIES } from "@/modules/routine/domain/categories";
import { eventData } from "./activities";
import { ensurePlan } from "./plan";

const instant = z.iso.datetime({ offset: true });
export const completedLogSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().min(1).max(120),
  category: z.enum(ROUTINE_CATEGORIES),
  startedAt: instant,
  endedAt: instant.nullable(),
  notes: z.string().trim().max(2000).optional(),
});

export type CompletedLog = z.input<typeof completedLogSchema>;

/** Records an actual event alongside the plan. ID, activity and history event commit together. */
export async function recordCompletedActivity(
  ctx: Ctx,
  raw: CompletedLog,
  links: { trainingSessionId?: string; mealId?: string } = {},
  now = new Date(),
) {
  const input = completedLogSchema.parse(raw);
  const startedAt = new Date(input.startedAt);
  const endedAt = input.endedAt === null ? null : new Date(input.endedAt);
  if (startedAt > now || (endedAt && (endedAt < startedAt || endedAt > now))) {
    throw new InvalidInputError("Choose a time that has already passed.");
  }
  if (endedAt && endedAt.getTime() - startedAt.getTime() > 86_400_000) {
    throw new InvalidInputError("An activity can cover at most 24 hours.");
  }
  const date = todayIn(ctx.tz, startedAt);
  const startMinute = instantToLocalMinute(startedAt, date, ctx.tz);
  const endMinute = endedAt ? instantToLocalMinute(endedAt, date, ctx.tz) : startMinute;

  return db.$transaction(async (tx) => {
    const existing = await tx.plannedActivity.findUnique({ where: { id: input.id }, select: { id: true, userId: true, status: true } });
    if (existing) {
      if (existing.userId !== ctx.userId || existing.status !== "completed") throw new NotFoundError("Activity");
      return { id: existing.id };
    }
    const { plan } = await ensurePlan(tx, ctx.userId, date);
    const created = await tx.plannedActivity.createMany({
      data: [{
        id: input.id, userId: ctx.userId, dailyPlanId: plan.id, title: input.title,
        category: input.category, status: "completed", notes: input.notes || null,
        plannedStartMinute: startMinute, plannedEndMinute: Math.max(startMinute + 1, endMinute),
        actualStartAt: startedAt, actualEndAt: endedAt,
        actualDurationMin: endedAt ? durationMinutes(startedAt, endedAt, 0) : null,
        ...links,
      }],
      skipDuplicates: true,
    });
    if (!created.count) {
      const replay = await tx.plannedActivity.findFirst({
        where: { id: input.id, userId: ctx.userId, status: "completed" },
        select: { id: true },
      });
      if (!replay) throw new NotFoundError("Activity");
      return replay;
    }
    await tx.activityEvent.create({
      data: eventData(ctx.userId, input.id, { type: "completed", at: endedAt ?? startedAt, payload: { mode: "logged" } }),
    });
    return { id: input.id };
  });
}
