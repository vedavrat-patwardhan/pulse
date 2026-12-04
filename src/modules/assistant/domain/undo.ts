import { z } from "zod";

// Undo payloads: the inverse operations of one Tempo action, stored in AssistantAction.undo.
// Every row carries the version it must still have when the undo runs; if anything changed since,
// the undo refuses instead of overwriting the newer edit.

/** Tables whose rows have `deletedAt` + `version` and can be soft-deleted / restored. */
export const SOFT_TABLES = ["routine_item", "planned_activity", "meal_entry", "water_log", "vacation", "exercise", "session_template"] as const;
export type SoftTable = (typeof SOFT_TABLES)[number];

const version = z.number().int().min(1);
const id = z.uuid();
const rowRef = z.object({ id, version });
const minute = z.number().int().min(0).max(2879);

export const undoOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("soft_delete"), table: z.enum(SOFT_TABLES), rows: z.array(rowRef).min(1) }),
  z.object({ op: z.literal("restore"), table: z.enum(SOFT_TABLES), rows: z.array(rowRef).min(1) }),
  z.object({
    op: z.literal("revert_item"),
    rows: z
      .array(z.object({ id, version, before: z.object({ title: z.string(), startMinute: minute, durationMin: minute }) }))
      .min(1),
  }),
  z.object({
    op: z.literal("revert_activity"),
    rows: z
      .array(
        z.object({
          id,
          version,
          before: z.object({ title: z.string(), plannedStartMinute: minute, plannedEndMinute: minute }),
        }),
      )
      .min(1),
  }),
  z.object({
    op: z.literal("revert_timeline"),
    rows: z.array(rowRef.extend({
      before: z.object({ plannedStartMinute: minute, plannedEndMinute: minute, rescheduledCount: z.number().int().min(0) }),
    })).min(1),
  }),
  /** Puts an ended vacation back (and restores its end date). */
  z.object({ op: z.literal("restore_vacation"), id, version, endDate: z.string() }),
]);
export type UndoOp = z.infer<typeof undoOpSchema>;

export const undoPayloadSchema = z.object({ v: z.literal(1), ops: z.array(undoOpSchema).min(1) });
export type UndoPayload = z.infer<typeof undoPayloadSchema>;

export const undoPayload = (...ops: UndoOp[]): UndoPayload => ({ v: 1, ops });

/** Parses a stored payload; null when it is missing or malformed (the action then cannot be undone). */
export function parseUndo(value: unknown): UndoPayload | null {
  const parsed = undoPayloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Row refs whose current version, after the tool soft-deleted them, is `before + 1`. */
export const deletedRefs = (rows: ReadonlyArray<{ id: string; version: number }>) =>
  rows.map((r) => ({ id: r.id, version: r.version + 1 }));

/** Undo of a soft-delete: restore the rows. `rows` carry the versions as they were BEFORE the delete. */
export function restoreAfterDelete(table: SoftTable, rows: ReadonlyArray<{ id: string; version: number }>): UndoOp | null {
  return rows.length === 0 ? null : { op: "restore", table, rows: deletedRefs(rows) };
}

/** Undo of a create: soft-delete the new rows (still at the version they were created with). */
export function deleteAfterCreate(table: SoftTable, rows: ReadonlyArray<{ id: string; version: number }>): UndoOp | null {
  return rows.length === 0 ? null : { op: "soft_delete", table, rows: rows.map((r) => ({ id: r.id, version: r.version })) };
}

/** Groups rows by a key so one `updateMany` can serve every row that shares the same change. */
export function groupBy<T>(rows: readonly T[], key: (row: T) => string): T[][] {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const bucket = map.get(k);
    if (bucket) bucket.push(row);
    else map.set(k, [row]);
  }
  return [...map.values()];
}

/** Undo is offered for a limited time (the receipt's drain ring uses the same window). */
export function undoDeadline(createdAt: Date, windowMs: number): Date {
  return new Date(createdAt.getTime() + windowMs);
}
