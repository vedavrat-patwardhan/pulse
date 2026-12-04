import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { plannedToInstant } from "@/lib/time";
import { recordedCompletion, reschedule, transition } from "../domain/status";
import type { TimelineEdit } from "../schemas";
import { commitTransition, eventData } from "./activities";
import { ensurePlan } from "./plan";

/** Edit a single day's activity rows. All callers supply the authenticated context and one transaction. */
export async function editDayTimeline(tx: Prisma.TransactionClient, ctx: Ctx, date: string, edits: TimelineEdit[], now: Date) {
  const ids = edits.flatMap((edit) => "id" in edit ? [edit.id] : []);
  if (new Set(ids).size !== ids.length) throw new InvalidInputError("Choose one change per activity.");
  const { userId, tz } = ctx;
  const original = ids.length ? await tx.plannedActivity.findMany({
    where: { userId, deletedAt: null, id: { in: ids }, dailyPlan: { localDate: toDbDate(date) } },
  }) : [];
  if (original.length !== ids.length) throw new NotFoundError("Activity on this day");
  const byId = new Map(original.map((row) => [row.id, row]));
  const changes = [];
  for (const edit of edits) {
    const actual = edit.action === "complete" || edit.action === "log" ? recordedCompletion(
      plannedToInstant(date, edit.startMinute, tz),
      edit.durationMin === undefined ? null : plannedToInstant(date, edit.startMinute + edit.durationMin, tz),
      now,
    ) : null;
    if (edit.action === "add" || edit.action === "log") {
      const { plan } = await ensurePlan(tx, userId, date);
      const row = await tx.plannedActivity.create({ data: {
        id: uuidv7(), userId, dailyPlanId: plan.id, title: edit.title, category: edit.category,
        plannedStartMinute: edit.startMinute, plannedEndMinute: edit.startMinute + (edit.durationMin ?? 1),
        ...actual?.patch,
        ...(edit.action === "log" && edit.notes ? { notes: edit.notes } : {}),
      } });
      if (actual) await tx.activityEvent.create({ data: eventData(userId, row.id, actual.event) });
      changes.push({ action: edit.action, before: null, row });
      continue;
    }
    const row = byId.get(edit.id)!;
    if (edit.baseVersion !== undefined && edit.baseVersion !== row.version) throw new ConflictError("PlannedActivity", row.id, row.version);
    if (edit.action === "skip" && row.status === "skipped") continue;
    if (edit.action === "move" && row.status === "upcoming" && row.plannedStartMinute === edit.startMinute &&
        (edit.durationMin === undefined || row.plannedEndMinute - row.plannedStartMinute === edit.durationMin)) continue;
    if (edit.action === "complete" && row.status === "completed" && row.actualStartAt?.getTime() === actual?.patch.actualStartAt.getTime() &&
        (row.actualEndAt?.getTime() ?? null) === (actual?.patch.actualEndAt?.getTime() ?? null)) continue;
    if (row.status !== "upcoming") throw new InvalidInputError(`"${row.title}" is already ${row.status.replace("_", " ")}. Open it in Timeline to review it.`);
    const result = edit.action === "skip" ? transition("skip", row, { now })
      : edit.action === "move" ? reschedule(row, {
        now, reason: "manual", startMinute: edit.startMinute,
        endMinute: edit.startMinute + (edit.durationMin ?? row.plannedEndMinute - row.plannedStartMinute),
      }) : actual!;
    changes.push({ action: edit.action, before: row, row: await commitTransition(tx, userId, row, result) });
  }
  return changes;
}
