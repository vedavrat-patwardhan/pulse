import { uuidv7 } from "uuidv7";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { instantToLocalMinute } from "@/lib/time";
import { defaultShiftAnchor, planShift } from "../domain/shift";
import { reschedule } from "../domain/status";
import { listActivities } from "../infrastructure/day-repository";
import {
  applyShiftSchema,
  previewShiftSchema,
  undoShiftSchema,
  type ApplyShiftInput,
  type PreviewShiftInput,
  type UndoShiftInput,
} from "../schemas";
import type { Prisma } from "@/generated/prisma/client";
import { eventData, updateWithVersion } from "./activities";
import { getOrCreateDailyPlan } from "./plan";

/**
 * Previews "Adjust day". `anchorMinute` defaults to now, or to the start of the earliest
 * already-late shiftable item so late items are part of the shift.
 */
export async function previewShift(ctx: Ctx, rawInput: PreviewShiftInput) {
  const { localDate, anchorMinute, deltaMin } = previewShiftSchema.parse(rawInput);
  const { plan } = await getOrCreateDailyPlan(ctx, localDate);
  const activities = await listActivities(db, ctx.userId, plan.id);

  const nowMinute = instantToLocalMinute(new Date(), localDate, ctx.tz);
  const anchor = anchorMinute ?? defaultShiftAnchor(activities, nowMinute);
  const result = planShift({ activities, anchorMinute: anchor, deltaMin });

  const byId = new Map(activities.map((a) => [a.id, a]));
  const title = (id: string) => byId.get(id)?.title ?? "";
  return {
    anchorMinute: anchor,
    deltaMin,
    moves: result.moves.map((m) => ({
      ...m,
      title: title(m.id),
      category: byId.get(m.id)!.category,
      baseVersion: byId.get(m.id)!.version,
    })),
    locked: result.locked.map((id) => {
      const a = byId.get(id)!;
      return { id, title: a.title, startMinute: a.plannedStartMinute, endMinute: a.plannedEndMinute };
    }),
    unfit: result.unfit.map((u) => ({ ...u, title: title(u.id) })),
  };
}

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 } as const;

/** All-or-nothing. Every moved activity gets a `rescheduled` event sharing one batchId. */
export async function applyShift(ctx: Ctx, rawInput: ApplyShiftInput) {
  const { localDate, moves, reason } = applyShiftSchema.parse(rawInput);
  const batchId = uuidv7();
  await db.$transaction(async (tx) => {
    const now = new Date();
    const rows = await tx.plannedActivity.findMany({
      where: { userId: ctx.userId, id: { in: moves.map((m) => m.id) }, deletedAt: null },
      include: { dailyPlan: { select: { localDate: true } } },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const planDate = toDbDate(localDate).getTime();

    const events: Prisma.ActivityEventCreateManyInput[] = [];
    for (const move of moves) {
      const activity = byId.get(move.id);
      if (!activity || activity.dailyPlan.localDate.getTime() !== planDate) throw new NotFoundError("PlannedActivity");
      if (activity.version !== move.baseVersion) throw new ConflictError("PlannedActivity", move.id, activity.version);
      if (activity.isFixed) throw new InvalidInputError(`"${activity.title}" is locked and can't be moved.`);

      const result = reschedule(activity, { startMinute: move.toStart, endMinute: move.toEnd, reason, now });
      await updateWithVersion(tx, ctx.userId, activity, result.patch);
      events.push(eventData(ctx.userId, activity.id, result.event, { batchId, payload: { versionAfter: move.baseVersion + 1 } }));
    }
    await tx.activityEvent.createMany({ data: events });
  }, TX_OPTIONS);
  return { batchId };
}

/**
 * Reverses a shift batch from its events. Refuses (ConflictError) when any moved activity was
 * touched after the batch. The reversal is itself a batch, so it can be undone too.
 */
export async function undoShift(ctx: Ctx, rawInput: UndoShiftInput) {
  const { batchId } = undoShiftSchema.parse(rawInput);
  const undoBatchId = uuidv7();
  const restored = await db.$transaction(async (tx) => {
    const events = await tx.activityEvent.findMany({
      where: { userId: ctx.userId, batchId, type: "rescheduled" },
      orderBy: { at: "asc" },
    });
    if (events.length === 0) throw new NotFoundError("Shift batch");
    const rows = await tx.plannedActivity.findMany({
      where: { userId: ctx.userId, id: { in: events.map((e) => e.activityId) } },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));

    const now = new Date();
    const undoEvents: Prisma.ActivityEventCreateManyInput[] = [];
    for (const e of events) {
      const activity = byId.get(e.activityId);
      const versionAfter = (e.payload as { versionAfter?: unknown } | null)?.versionAfter;
      if (!activity || activity.deletedAt || typeof versionAfter !== "number" || activity.version !== versionAfter) {
        throw new ConflictError("PlannedActivity", e.activityId, activity?.version ?? 0);
      }
      if (
        e.fromStartMinute === null ||
        e.fromEndMinute === null ||
        e.toStartMinute === null ||
        e.toEndMinute === null
      ) {
        throw new ConflictError("PlannedActivity", e.activityId, activity.version);
      }
      await updateWithVersion(tx, ctx.userId, activity, {
        plannedStartMinute: e.fromStartMinute,
        plannedEndMinute: e.fromEndMinute,
        rescheduledCount: Math.max(0, activity.rescheduledCount - 1),
      });
      undoEvents.push(
        eventData(
          ctx.userId,
          activity.id,
          {
            type: "rescheduled",
            at: now,
            fromStartMinute: e.toStartMinute,
            toStartMinute: e.fromStartMinute,
            fromEndMinute: e.toEndMinute,
            toEndMinute: e.fromEndMinute,
            reason: "manual",
          },
          { batchId: undoBatchId, payload: { undoOfBatchId: batchId, versionAfter: activity.version + 1 } },
        ),
      );
    }
    await tx.activityEvent.createMany({ data: undoEvents });
    return events.length;
  }, TX_OPTIONS);
  return { batchId: undoBatchId, undoneBatchId: batchId, restored };
}
