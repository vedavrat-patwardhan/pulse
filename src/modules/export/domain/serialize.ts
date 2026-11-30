import { fromDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import type { ExportTable } from "./registry";

/** Columns that are `@db.Date`: written as "YYYY-MM-DD", never as a timestamp. */
export const DATE_ONLY_FIELDS: ReadonlySet<string> = new Set([
  "localDate",
  "wakeDate",
  "startDate",
  "dueDate",
  "effectiveFrom",
  "birthDate",
]);

/** Columns the export leaves out: the owner (it is always you) and the soft-delete marker (deleted rows are not exported). */
export const OMITTED_FIELDS: ReadonlySet<string> = new Set(["userId", "deletedAt"]);

/** "plannedStartMinute" -> "planned_start_minute". */
export function toSnake(name: string): string {
  return name.replace(/([A-Z])/g, "_$1").toLowerCase();
}

export type ExportColumn = { field: string; key: string };

/** Output columns of a table: its stored columns (minus omitted ones), then `local_date` when it is not already one. */
export function columnsOf(table: ExportTable, fields: readonly string[]): ExportColumn[] {
  const cols = fields.filter((f) => !OMITTED_FIELDS.has(f) && !table.omit?.includes(f)).map((field) => ({ field, key: toSnake(field) }));
  const needsLocalDate = table.localDate && !(table.localDate.kind === "column" && table.localDate.field === "localDate");
  return needsLocalDate ? [...cols, { field: "local_date", key: "local_date" }] : cols;
}

function localDateOf(table: ExportTable, row: Record<string, unknown>, tz: string): string | null {
  const spec = table.localDate;
  if (!spec) return null;
  const v = row[spec.field];
  if (!(v instanceof Date)) return null;
  return spec.kind === "column" ? fromDbDate(v) : todayIn(tz, v);
}

/** One database row as a flat export record: ISO 8601 UTC timestamps, plain YYYY-MM-DD dates, ids untouched. */
export function serializeRow(
  table: ExportTable,
  columns: readonly ExportColumn[],
  row: Record<string, unknown>,
  tz: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of columns) {
    if (c.field === "local_date") {
      out[c.key] = localDateOf(table, row, tz);
      continue;
    }
    const v = row[c.field];
    if (v instanceof Date) out[c.key] = DATE_ONLY_FIELDS.has(c.field) ? fromDbDate(v) : v.toISOString();
    else out[c.key] = v === undefined ? null : v;
  }
  return out;
}
