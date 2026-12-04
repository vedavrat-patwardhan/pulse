import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Ctx } from "@/lib/context";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { fromDbDate, toDbDate } from "@/lib/local-date";
import { findOverlap } from "@/modules/vacation";
import { UNDO_WINDOW_MS } from "../domain/constants";
import { groupBy, parseUndo, undoDeadline, type SoftTable, type UndoOp } from "../domain/undo";
import { findAction } from "../infrastructure/assistant-repository";
import { auditBatch } from "./action-log";

type Tx = Prisma.TransactionClient;
const TX_OPTS = { timeout: 20_000, maxWait: 10_000 };

/** The undo can't run safely (rows changed since, or the window passed). The route answers 409. */
export class UndoRefusedError extends Error {
  readonly code = "UNDO_REFUSED" as const;
  constructor(message: string) {
    super(message);
    this.name = "UndoRefusedError";
  }
}

const CHANGED = "That has been changed since, so I can't undo it safely. Please adjust it by hand.";

type Updater = { updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ count: number }> };

/** Every soft-deletable table has `userId`, `deletedAt` and `version`; this is the one place that picks the model. */
function softModel(tx: Tx, table: SoftTable): Updater {
  const models = {
    routine_item: tx.routineItem,
    planned_activity: tx.plannedActivity,
    meal_entry: tx.mealEntry,
    water_log: tx.waterLog,
    vacation: tx.vacation,
    exercise: tx.exercise,
    session_template: tx.sessionTemplate,
  };
  return models[table] as unknown as Updater;
}

const ENTITY: Record<SoftTable, string> = {
  routine_item: "routine_item",
  planned_activity: "planned_activity",
  meal_entry: "meal_entry",
  water_log: "water_log",
  vacation: "vacation",
  exercise: "exercise",
  session_template: "session_template",
};

async function applyOp(tx: Tx, userId: string, op: UndoOp, actionId: string, now: Date): Promise<void> {
  switch (op.op) {
    case "soft_delete":
    case "restore": {
      const model = softModel(tx, op.table);
      const restoring = op.op === "restore";
      for (const group of groupBy(op.rows, (r) => String(r.version))) {
        const res = await model.updateMany({
          where: { id: { in: group.map((r) => r.id) }, userId, version: group[0]!.version, deletedAt: restoring ? { not: null } : null },
          data: { deletedAt: restoring ? null : now, version: { increment: 1 } },
        });
        if (res.count !== group.length) throw new UndoRefusedError(CHANGED);
      }
      await auditBatch(tx, { userId, entity: ENTITY[op.table], ids: op.rows.map((r) => r.id), action: restoring ? "restore" : "delete", actionId });
      return;
    }
    case "revert_item": {
      for (const group of groupBy(op.rows, (r) => `${r.version}|${r.before.title}|${r.before.startMinute}|${r.before.durationMin}`)) {
        const b = group[0]!.before;
        const res = await tx.routineItem.updateMany({
          where: { id: { in: group.map((r) => r.id) }, userId, version: group[0]!.version, deletedAt: null },
          data: { title: b.title, startMinute: b.startMinute, durationMin: b.durationMin, version: { increment: 1 } },
        });
        if (res.count !== group.length) throw new UndoRefusedError(CHANGED);
      }
      await auditBatch(tx, { userId, entity: "routine_item", ids: op.rows.map((r) => r.id), action: "update", actionId });
      return;
    }
    case "revert_activity": {
      for (const group of groupBy(op.rows, (r) => `${r.version}|${r.before.title}|${r.before.plannedStartMinute}|${r.before.plannedEndMinute}`)) {
        const b = group[0]!.before;
        const res = await tx.plannedActivity.updateMany({
          // Only activities that still haven't started: an undo must not rewrite what the user has since done.
          where: { id: { in: group.map((r) => r.id) }, userId, version: group[0]!.version, deletedAt: null, status: "upcoming" },
          data: { title: b.title, plannedStartMinute: b.plannedStartMinute, plannedEndMinute: b.plannedEndMinute, version: { increment: 1 } },
        });
        if (res.count !== group.length) throw new UndoRefusedError(CHANGED);
      }
      await auditBatch(tx, { userId, entity: "planned_activity", ids: op.rows.map((r) => r.id), action: "update", actionId });
      return;
    }
    case "revert_timeline": {
      for (const row of op.rows) {
        const res = await tx.plannedActivity.updateMany({
          where: { id: row.id, userId, version: row.version, deletedAt: null },
          data: {
            ...row.before, status: "upcoming", actualStartAt: null, actualEndAt: null,
            actualDurationMin: null, pausedMs: 0, durationOverridden: false, version: { increment: 1 },
          },
        });
        if (res.count !== 1) throw new UndoRefusedError(CHANGED);
      }
      await auditBatch(tx, { userId, entity: "planned_activity", ids: op.rows.map((row) => row.id), action: "update", actionId });
      return;
    }
    case "restore_vacation": {
      const row = await tx.vacation.findFirst({ where: { id: op.id, userId }, select: { startDate: true } });
      if (!row) throw new UndoRefusedError(CHANGED);
      const start = fromDbDate(row.startDate);
      const others = (await tx.vacation.findMany({ where: { userId, deletedAt: null, id: { not: op.id } } })).map((v) => ({
        id: v.id,
        startDate: fromDbDate(v.startDate),
        endDate: fromDbDate(v.endDate),
      }));
      if (findOverlap(others, { startDate: start, endDate: op.endDate })) throw new UndoRefusedError(CHANGED);
      const res = await tx.vacation.updateMany({
        where: { id: op.id, userId, version: op.version },
        data: { deletedAt: null, endDate: toDbDate(op.endDate), version: { increment: 1 } },
      });
      if (res.count !== 1) throw new UndoRefusedError(CHANGED);
      await auditBatch(tx, { userId, entity: "vacation", ids: [op.id], action: "update", actionId });
      return;
    }
  }
}

export type UndoResult = { id: string; summary: string; alreadyUndone: boolean };

/**
 * Applies the inverse of one Tempo action, all or nothing. Own actions only (another user's id is "not found").
 * Idempotent: undoing twice returns `alreadyUndone`. Refuses when any affected row has changed since (version
 * checks), or when the undo window has passed.
 */
export async function undoAction(ctx: Ctx, actionId: string, now: Date = new Date()): Promise<UndoResult> {
  const action = await findAction(ctx.userId, actionId);
  if (!action) throw new NotFoundError("Action");
  if (action.undoneAt) return { id: action.id, summary: action.summary, alreadyUndone: true };

  const payload = parseUndo(action.undo);
  if (!payload) throw new InvalidInputError("This action can't be undone.");
  if (now.getTime() > undoDeadline(action.createdAt, UNDO_WINDOW_MS).getTime()) {
    throw new UndoRefusedError("It's been too long to undo that automatically. Please adjust it by hand.");
  }

  return db.$transaction(async (tx) => {
    // Claim first: a concurrent second undo sees count 0 and returns instead of running the inverse twice.
    const claim = await tx.assistantAction.updateMany({ where: { id: action.id, userId: ctx.userId, undoneAt: null }, data: { undoneAt: now } });
    if (claim.count === 0) return { id: action.id, summary: action.summary, alreadyUndone: true };
    for (const op of payload.ops) await applyOp(tx, ctx.userId, op, action.id, now);
    return { id: action.id, summary: action.summary, alreadyUndone: false };
  }, TX_OPTS);
}
