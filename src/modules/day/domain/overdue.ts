import { transition, type TransitionActivity, type TransitionResult } from "./status";

// "Catch-up": a day that has run far ahead of what was logged. Past this point a "shift the day"
// prompt is absurd (shifting by 495 minutes helps nobody), so the UI offers to resolve the earlier
// activities one by one instead.

/** Drift above this (minutes) is too large for a shift. */
export const SHIFT_MAX_DRIFT_MIN = 120;
/** Drift above this (minutes) is worth offering a shift for. */
export const SHIFT_MIN_DRIFT_MIN = 10;
/** This many overdue activities is a catch-up, however small the drift. */
export const CATCH_UP_OVERDUE_COUNT = 3;

export type DriftPrompt = "catch-up" | "shift" | null;

/**
 * Which prompt the Today screen shows for a day that is running late.
 * - catch-up: three or more activities are overdue, or the drift is huge and there are overdue ones to review.
 * - shift: a modest drift (11 to 120 minutes).
 * - null: on time, or a huge drift with nothing to review (e.g. one long-running activity).
 */
export function pickDriftPrompt({ drift, overdueCount }: { drift: number; overdueCount: number }): DriftPrompt {
  if (overdueCount >= CATCH_UP_OVERDUE_COUNT) return "catch-up";
  if (drift > SHIFT_MAX_DRIFT_MIN) return overdueCount > 0 ? "catch-up" : null;
  return drift > SHIFT_MIN_DRIFT_MIN ? "shift" : null;
}

export type OverdueAction = "done" | "skip";

/**
 * The state-machine step for one overdue activity. "done" is `completeNow` with the planned
 * duration (we do not know what really happened, so the plan is the best record); "skip" is a skip.
 * Throws InvalidTransitionError when the activity is not in a state that allows it.
 */
export function resolveOverdueTransition(
  action: OverdueAction,
  activity: TransitionActivity,
  opts: { now: Date; dayStart: Date | null },
): TransitionResult {
  return action === "done"
    ? transition("completeNow", activity, { now: opts.now, dayStart: opts.dayStart })
    : transition("skip", activity, { now: opts.now, reason: "Not logged" });
}
