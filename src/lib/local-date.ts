import { z } from "zod";

// Pure helpers for "YYYY-MM-DD" local dates. A Prisma `@db.Date` column round-trips as a
// UTC-midnight Date, so these are the only conversions between the two (never go through
// toISOString() of a local instant).

const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written as "YYYY-MM-DD" (rejects 2026-02-30). */
export function isLocalDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = LOCAL_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Zod schema for a valid "YYYY-MM-DD" local date. */
export const localDateSchema = z.string().refine(isLocalDate, "Expected a date as YYYY-MM-DD");

/** "YYYY-MM-DD" -> Date at UTC midnight (what Prisma stores for `@db.Date`). */
export function toDbDate(localDate: string): Date {
  if (!isLocalDate(localDate)) throw new Error(`Invalid local date "${localDate}", expected YYYY-MM-DD.`);
  return new Date(`${localDate}T00:00:00.000Z`);
}

/** UTC-midnight Date -> "YYYY-MM-DD". */
export function fromDbDate(date: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Calendar arithmetic on a local date (DST-free because it is done in UTC). */
export function addDays(localDate: string, days: number): string {
  const d = toDbDate(localDate);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDbDate(d);
}

/** 0..6 with Sunday = 0. */
export function weekdayOf(localDate: string): number {
  return toDbDate(localDate).getUTCDay();
}
