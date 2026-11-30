import { isBackground, type RoutineCategory } from "@/modules/routine/domain/categories";
import type { ActivityStatus } from "./status";

export type SummaryActivity = {
  category: RoutineCategory;
  status: ActivityStatus;
  plannedStartMinute: number;
  plannedEndMinute: number;
  isOptional: boolean;
};

export type DaySummary<T> = {
  total: number;
  completed: number;
  skipped: number;
  pending: number;
  /** completed / (total - skipped - optional-not-started), rounded; null when nothing counts yet. */
  completionPct: number | null;
  /** The in-progress activity (else the first paused one). */
  current: T | null;
  /** First upcoming, non-background activity that has not ended yet. */
  next: T | null;
  /** Upcoming, non-optional, non-background activities whose planned end has passed. */
  overdue: T[];
};

const byStart = (a: SummaryActivity, b: SummaryActivity) =>
  a.plannedStartMinute - b.plannedStartMinute || a.plannedEndMinute - b.plannedEndMinute;

/**
 * `onVacation`: the day is inactive, not missed. Existing activities are left alone but excluded from the
 * completion %, and nothing is "next" or "overdue" (no catch-up prompts). Started activities still show as current.
 */
export function summarizeDay<T extends SummaryActivity>(
  activities: readonly T[],
  nowMinute: number,
  opts: { onVacation?: boolean } = {},
): DaySummary<T> {
  const sorted = [...activities].sort(byStart);
  const count = (s: ActivityStatus) => sorted.filter((a) => a.status === s).length;

  const total = sorted.length;
  const completed = count("completed");
  const skipped = count("skipped");
  const pending = count("upcoming") + count("in_progress") + count("paused");
  const optionalNotStarted = sorted.filter((a) => a.isOptional && a.status === "upcoming").length;

  const denominator = total - skipped - optionalNotStarted;
  const completionPct = !opts.onVacation && denominator > 0 ? Math.round((completed / denominator) * 100) : null;

  const upcoming = sorted.filter((a) => a.status === "upcoming" && !isBackground(a.category));

  return {
    total,
    completed,
    skipped,
    pending,
    completionPct,
    current:
      sorted.find((a) => a.status === "in_progress") ?? sorted.find((a) => a.status === "paused") ?? null,
    next: opts.onVacation ? null : (upcoming.find((a) => a.plannedEndMinute > nowMinute) ?? null),
    overdue: opts.onVacation ? [] : upcoming.filter((a) => !a.isOptional && a.plannedEndMinute <= nowMinute),
  };
}
