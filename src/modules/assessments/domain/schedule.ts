import { addDays } from "@/lib/local-date";

/** Training-plan weeks at which an assessment is due; 0 is the baseline at the plan's start date. */
export const CHECKPOINT_WEEKS = [0, 4, 8, 12, 16] as const;

export type Checkpoint = { weekNumber: number; dueDate: string };

/** Checkpoints for a plan of `planWeeks` weeks starting on `startDate`: due = startDate + 7 x week days. */
export function buildCheckpoints(startDate: string, planWeeks: number): Checkpoint[] {
  return CHECKPOINT_WEEKS.filter((w) => w <= planWeeks).map((weekNumber) => ({
    weekNumber,
    dueDate: addDays(startDate, 7 * weekNumber),
  }));
}

export type CheckpointStatus = "done" | "overdue" | "due" | "upcoming";

/** A checkpoint opens this many days before its due date... */
export const DUE_WINDOW_BEFORE_DAYS = 3;
/** ...and becomes overdue this many days after it. */
export const OVERDUE_AFTER_DAYS = 6;

export function checkpointStatus(dueDate: string, done: boolean, today: string): CheckpointStatus {
  if (done) return "done";
  if (today > addDays(dueDate, OVERDUE_AFTER_DAYS)) return "overdue";
  if (today >= addDays(dueDate, -DUE_WINDOW_BEFORE_DAYS)) return "due";
  return "upcoming";
}

export function checkpointLabel(weekNumber: number): string {
  return weekNumber === 0 ? "Baseline" : `Week ${weekNumber}`;
}
