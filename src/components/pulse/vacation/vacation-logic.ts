import { vacationLength } from "@/modules/vacation/domain/vacation";

// Pure helpers for the vacation screens (no server imports beyond the pure domain).

export type VacationDto = { id: string; version: number; startDate: string; endDate: string; note: string | null };

export function toVacationDto(v: { id: string; version: number; startDate: string; endDate: string; note: string | null }): VacationDto {
  return { id: v.id, version: v.version, startDate: v.startDate, endDate: v.endDate, note: v.note };
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "17 Dec" (adds the year when it isn't `currentYear`). */
export function formatVacationDate(localDate: string, currentYear?: string): string {
  const [y, m, d] = localDate.split("-").map(Number);
  const base = `${d} ${MONTH_SHORT[m - 1]}`;
  return currentYear && String(y) !== currentYear ? `${base} ${y}` : base;
}

/** "3 Dec to 17 Dec" or "3 Dec" for a single day. */
export function formatVacationRange(v: { startDate: string; endDate: string }, today: string): string {
  const year = today.slice(0, 4);
  return v.startDate === v.endDate
    ? formatVacationDate(v.startDate, year)
    : `${formatVacationDate(v.startDate, year)} to ${formatVacationDate(v.endDate, year)}`;
}

export function daysLabel(v: { startDate: string; endDate: string }): string {
  const n = vacationLength(v.startDate, v.endDate);
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/** The /me row detail: where the user is with vacations right now. */
export function vacationRowSummary(
  state: { current: { endDate: string } | null; next: { startDate: string } | null },
  today: string,
): string {
  const year = today.slice(0, 4);
  if (state.current) return `On vacation until ${formatVacationDate(state.current.endDate, year)}`;
  if (state.next) return `Next: from ${formatVacationDate(state.next.startDate, year)}`;
  return "Pause reminders and plans while you're away";
}
