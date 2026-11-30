import { addDays, isLocalDate, weekdayOf } from "@/lib/local-date";

const ISO_WEEK = /^(\d{4})-W(\d{2})$/;

const mondayOf = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));

/**
 * `week` accepts any local date (the week that contains it) or an ISO week such as "2026-W48".
 * Returns that week's Monday, or null when the value is neither.
 */
export function weekStartFromParam(value: string): string | null {
  if (isLocalDate(value)) return mondayOf(value);
  const m = ISO_WEEK.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > 53) return null;
  // 4 January is always in ISO week 1.
  const monday = addDays(mondayOf(`${year}-01-04`), (week - 1) * 7);
  // Week 53 only exists in some years: the Thursday must still be in `year`.
  return addDays(monday, 3).startsWith(`${year}-`) ? monday : null;
}
