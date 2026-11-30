import { toDbDate } from "@/lib/local-date";
import { localDayBounds } from "@/lib/time";
import type { ExportTable, RangeSpec } from "./registry";

export type DateRange = { from?: string; to?: string };

type Where = Record<string, unknown>;

function rangeFilter(spec: RangeSpec, range: DateRange, tz: string): Where | null {
  if (!range.from && !range.to) return null;
  switch (spec.kind) {
    case "none":
      return null;
    case "date": {
      const bounds: Where = {};
      if (range.from) bounds.gte = toDbDate(range.from);
      if (range.to) bounds.lte = toDbDate(range.to);
      return { [spec.field]: bounds };
    }
    case "instant": {
      const bounds: Where = {};
      if (range.from) bounds.gte = localDayBounds(range.from, tz).start;
      if (range.to) bounds.lt = localDayBounds(range.to, tz).end;
      return { [spec.field]: bounds };
    }
    case "via": {
      const inner = rangeFilter(spec.parent, range, tz);
      return inner ? { [spec.relation]: inner } : null;
    }
  }
}

/** The Prisma `where` for one table: only the caller's rows, not soft-deleted, inside the range. */
export function buildWhere(
  table: ExportTable,
  userId: string,
  range: DateRange,
  tz: string,
  softDelete: boolean,
): Where {
  return {
    [table.userKey ?? "userId"]: userId,
    ...(softDelete ? { deletedAt: null } : {}),
    ...(rangeFilter(table.range, range, tz) ?? {}),
  };
}
