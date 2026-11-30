import { addDays } from "@/lib/local-date";

// Pure vacation rules. Dates are inclusive "YYYY-MM-DD" local dates (the user's timezone).

export const MAX_VACATION_DAYS = 366;

export type VacationRange = { startDate: string; endDate: string };

/** Whole days covered by an inclusive range (a one-day vacation is 1). */
export function vacationLength(startDate: string, endDate: string): number {
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Null when the range is valid, else a user-facing reason. */
export function rangeProblem(startDate: string, endDate: string): string | null {
  if (endDate < startDate) return "The end date can't be before the start date.";
  if (vacationLength(startDate, endDate) > MAX_VACATION_DAYS) return `A vacation can last at most ${MAX_VACATION_DAYS} days.`;
  return null;
}

/** Every date in the inclusive range, ascending. Empty when `to` is before `from`. */
export function expandRange(from: string, to: string): string[] {
  if (to < from) return [];
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function isOnVacation(vacations: readonly VacationRange[], date: string): boolean {
  return vacations.some((v) => v.startDate <= date && date <= v.endDate);
}

export function rangesOverlap(a: VacationRange, b: VacationRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** The first existing vacation (other than `excludeId`) that overlaps `range`, or null. */
export function findOverlap<T extends VacationRange & { id: string }>(
  existing: readonly T[],
  range: VacationRange,
  excludeId?: string,
): T | null {
  return existing.find((v) => v.id !== excludeId && rangesOverlap(v, range)) ?? null;
}

/** The set of dates within [from, to] that fall inside any vacation. */
export function vacationDateSet(vacations: readonly VacationRange[], from: string, to: string): Set<string> {
  const set = new Set<string>();
  for (const v of vacations) {
    const s = v.startDate < from ? from : v.startDate;
    const e = v.endDate > to ? to : v.endDate;
    for (const d of expandRange(s, e)) set.add(d);
  }
  return set;
}

/** Splits vacations around `today`: current (covers today), upcoming (starts later), past (ended). */
export function classifyVacations<T extends VacationRange>(vacations: readonly T[], today: string) {
  const sorted = [...vacations].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return {
    current: sorted.find((v) => v.startDate <= today && today <= v.endDate) ?? null,
    upcoming: sorted.filter((v) => v.startDate > today),
    past: sorted.filter((v) => v.endDate < today).reverse(),
  };
}
