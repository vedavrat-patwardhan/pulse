import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { resolveAt } from "@/lib/at";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, InvalidTransitionError, NotFoundError } from "@/lib/errors";
import { fromDbDate } from "@/lib/local-date";
import { durationMinutes, localDayBounds } from "@/lib/time";
import {
  findActivity,
  lastPausedAt,
  type LoadedActivity,
} from "../infrastructure/day-repository";
import {
  plannedCompletionWindow,
  recordedCompletion,
  reschedule,
  transition,
  type TransitionAction,
  type TransitionResult,
} from "../domain/status";
import {
  activityRefSchema,
  addActivitySchema,
  completeNowSchema,
  correctActivityTimesSchema,
  deleteActivitySchema,
  rescheduleActivitySchema,
  skipActivitySchema,
  transitionRefSchema,
  updateActivitySchema,
  type AddActivityInput,
  type ActivityRefInput,
  type CompleteNowInput,
  type CorrectActivityTimesInput,
  type DeleteActivityInput,
  type RescheduleActivityInput,
  type SkipActivityInput,
  type TransitionRefInput,
  type UpdateActivityInput,
} from "../schemas";
import { ensurePlan } from "./plan";

type Tx = Prisma.TransactionClient;

export async function loadActivity(tx: Tx, userId: string, id: string, baseVersion: number): Promise<LoadedActivity> {
  const activity = await findActivity(tx, userId, id);
  if (!activity) throw new NotFoundError("PlannedActivity");
  if (activity.version !== baseVersion) throw new ConflictError("PlannedActivity", id, activity.version);
  return activity;
}

/** Compare-and-set on version. */
export async function updateWithVersion(
  tx: Tx,
  userId: string,
  current: { id: string; version: number },
  patch: TransitionResult["patch"],
) {
  const res = await tx.plannedActivity.updateMany({
    where: { id: current.id, userId, version: current.version, deletedAt: null },
    data: { ...patch, version: { increment: 1 } },
  });
  if (res.count === 0) throw new ConflictError("PlannedActivity", current.id, current.version + 1);
}

/** Row for `activityEvent.createMany` / `create`. */
export function eventData(
  userId: string,
  activityId: string,
  event: TransitionResult["event"],
  extra: { batchId?: string; payload?: Record<string, unknown> } = {},
): Prisma.ActivityEventCreateManyInput {
  return {
    id: uuidv7(),
    userId,
    activityId,
    type: event.type,
    at: event.at,
    fromStartMinute: event.fromStartMinute,
    toStartMinute: event.toStartMinute,
    fromEndMinute: event.fromEndMinute,
    toEndMinute: event.toEndMinute,
    reason: event.reason,
    batchId: extra.batchId,
    payload: { ...event.payload, ...extra.payload } as Prisma.InputJsonValue,
  };
}

/** Compare-and-set on version, then append the event. Returns the updated row. */
export async function commitTransition(
  tx: Tx,
  userId: string,
  current: { id: string; version: number },
  result: TransitionResult,
  extra: { batchId?: string; payload?: Record<string, unknown> } = {},
) {
  await updateWithVersion(tx, userId, current, result.patch);
  await tx.activityEvent.create({ data: eventData(userId, current.id, result.event, extra) });
  return tx.plannedActivity.findFirstOrThrow({ where: { id: current.id, userId } });
}

async function perform(
  ctx: Ctx,
  action: TransitionAction,
  input: { id: string; baseVersion: number; at?: string; reason?: string; durationMin?: number },
) {
  return db.$transaction(async (tx) => {
    const activity = await loadActivity(tx, ctx.userId, input.id, input.baseVersion);
    const now = resolveAt(input.at);
    const accountsPause = activity.status === "paused" && (action === "resume" || action === "complete");
    const result = transition(action, activity, {
      now,
      pausedAt: accountsPause ? await lastPausedAt(tx, ctx.userId, activity.id) : null,
      durationMin: input.durationMin,
      reason: input.reason,
      dayStart:
        action === "completeNow"
          ? localDayBounds(fromDbDate(activity.dailyPlan.localDate), ctx.tz).start
          : null,
    });
    const updated = await commitTransition(tx, ctx.userId, activity, result);
    if (action === "reopen") {
      // Reopening discards recorded actuals: that is an edit to past data.
      await writeAudit(tx, {
        userId: ctx.userId,
        entity: "planned_activity",
        entityId: activity.id,
        action: "update",
        before: activity,
        after: updated,
        actor: "user",
      });
    }
    return updated;
  });
}

export const startActivity = (ctx: Ctx, input: TransitionRefInput) =>
  perform(ctx, "start", transitionRefSchema.parse(input));
export const pauseActivity = (ctx: Ctx, input: TransitionRefInput) =>
  perform(ctx, "pause", transitionRefSchema.parse(input));
export const resumeActivity = (ctx: Ctx, input: TransitionRefInput) =>
  perform(ctx, "resume", transitionRefSchema.parse(input));
export const completeActivity = (ctx: Ctx, input: TransitionRefInput) =>
  perform(ctx, "complete", transitionRefSchema.parse(input));
export const completeNow = (ctx: Ctx, input: CompleteNowInput) =>
  perform(ctx, "completeNow", completeNowSchema.parse(input));

export async function completeAsPlanned(ctx: Ctx, rawInput: ActivityRefInput) {
  const input = activityRefSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const activity = await loadActivity(tx, ctx.userId, input.id, input.baseVersion);
    if (activity.status !== "upcoming") throw new InvalidTransitionError("mark completed", activity.status);
    const now = new Date();
    const times = plannedCompletionWindow(activity, fromDbDate(activity.dailyPlan.localDate), ctx.tz, now);
    if (!times) throw new InvalidInputError("The activity needs a valid scheduled time that has already passed.");
    return commitTransition(tx, ctx.userId, activity, recordedCompletion(times.start, times.end, now, "planned"));
  });
}

export const skipActivity = (ctx: Ctx, input: SkipActivityInput) =>
  perform(ctx, "skip", skipActivitySchema.parse(input));
export const reopenActivity = (ctx: Ctx, input: TransitionRefInput) =>
  perform(ctx, "reopen", transitionRefSchema.parse(input));

export async function rescheduleActivity(ctx: Ctx, rawInput: RescheduleActivityInput) {
  const input = rescheduleActivitySchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const activity = await loadActivity(tx, ctx.userId, input.id, input.baseVersion);
    const result = reschedule(activity, {
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      reason: input.reason,
      now: new Date(),
    });
    return commitTransition(tx, ctx.userId, activity, result);
  });
}

/**
 * Corrects recorded actual times after the fact. A given `durationMin` overrides the derived
 * duration (durationOverridden); otherwise the duration is re-derived from start/end/paused.
 */
export async function correctActivityTimes(ctx: Ctx, rawInput: CorrectActivityTimesInput) {
  const input = correctActivityTimesSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const activity = await loadActivity(tx, ctx.userId, input.id, input.baseVersion);
    if (!["in_progress", "paused", "completed"].includes(activity.status)) {
      throw new InvalidTransitionError("correct the times of", activity.status);
    }
    if (input.actualEndAt && activity.status !== "completed") {
      throw new InvalidInputError("Only a completed activity has an end time.");
    }

    const start = input.actualStartAt ?? activity.actualStartAt;
    const end = input.actualEndAt ?? activity.actualEndAt;
    if (start && end && end.getTime() < start.getTime()) {
      throw new InvalidInputError("End time can't be before the start time.");
    }

    let actualDurationMin = activity.actualDurationMin;
    let durationOverridden = activity.durationOverridden;
    if (input.durationMin !== undefined) {
      actualDurationMin = input.durationMin;
      durationOverridden = true;
    } else if (start && end) {
      actualDurationMin = durationMinutes(start, end, activity.pausedMs);
      durationOverridden = false;
    }

    const snapshot = (a: {
      actualStartAt: Date | null;
      actualEndAt: Date | null;
      actualDurationMin: number | null;
      durationOverridden: boolean;
    }) => ({
      actualStartAt: a.actualStartAt?.toISOString() ?? null,
      actualEndAt: a.actualEndAt?.toISOString() ?? null,
      actualDurationMin: a.actualDurationMin,
      durationOverridden: a.durationOverridden,
    });

    const now = new Date();
    const updated = await commitTransition(
      tx,
      ctx.userId,
      activity,
      {
        patch: { actualStartAt: start, actualEndAt: end, actualDurationMin, durationOverridden },
        event: {
          type: "time_corrected",
          at: now,
          payload: {
            before: snapshot(activity),
            after: snapshot({ actualStartAt: start, actualEndAt: end, actualDurationMin, durationOverridden }),
          },
        },
      },
    );
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "planned_activity",
      entityId: activity.id,
      action: "update",
      before: activity,
      after: updated,
      actor: "user",
    });
    return updated;
  });
}

export async function addActivity(ctx: Ctx, rawInput: AddActivityInput) {
  const input = addActivitySchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const { plan } = await ensurePlan(tx, ctx.userId, input.localDate);
    const last = await tx.plannedActivity.aggregate({
      where: { userId: ctx.userId, dailyPlanId: plan.id, deletedAt: null },
      _max: { sortOrder: true },
    });
    return tx.plannedActivity.create({
      data: {
        id: uuidv7(),
        userId: ctx.userId,
        dailyPlanId: plan.id,
        title: input.title,
        category: input.category,
        plannedStartMinute: input.startMinute,
        plannedEndMinute: input.endMinute,
        isFixed: input.isFixed,
        isOptional: input.isOptional,
        description: input.description ?? null,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
    });
  });
}

export async function updateActivity(ctx: Ctx, rawInput: UpdateActivityInput) {
  const { id, baseVersion, patch } = updateActivitySchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const activity = await loadActivity(tx, ctx.userId, id, baseVersion);
    const res = await tx.plannedActivity.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { ...patch, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("PlannedActivity", id, baseVersion + 1);
    if (patch.notes !== undefined && patch.notes !== activity.notes) {
      await tx.activityEvent.create({
        data: {
          id: uuidv7(),
          userId: ctx.userId,
          activityId: id,
          type: "note",
          at: new Date(),
          payload: { notes: patch.notes },
        },
      });
    }
    return tx.plannedActivity.findFirstOrThrow({ where: { id, userId: ctx.userId } });
  });
}

/** Soft delete with an audit entry. */
export async function deleteActivity(ctx: Ctx, rawInput: DeleteActivityInput) {
  const { id, baseVersion } = deleteActivitySchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadActivity(tx, ctx.userId, id, baseVersion);
    const res = await tx.plannedActivity.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("PlannedActivity", id, baseVersion + 1);
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "planned_activity",
      entityId: id,
      action: "delete",
      before,
      actor: "user",
    });
    return { id };
  });
}
