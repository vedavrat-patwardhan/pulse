import type { RoutineCategory } from "@/modules/routine/domain/categories";
import { isBackground } from "@/modules/routine/domain/categories";
import type { ActivityStatus } from "./status";

// Pure schedule-shift engine ("Adjust day", journey J3). Never deletes anything: items that
// cannot be moved are reported as `unfit`.
//
// `work` is a background block: it is never moved, and moved items may overlap it.

export type ShiftActivity = {
  id: string;
  category: RoutineCategory;
  status: ActivityStatus;
  plannedStartMinute: number;
  plannedEndMinute: number;
  isFixed: boolean;
  isOptional: boolean;
};

export type ShiftMove = { id: string; fromStart: number; fromEnd: number; toStart: number; toEnd: number };
export type ShiftUnfit = { id: string; reason: string; suggestSkip: boolean };
export type ShiftPlan = { moves: ShiftMove[]; locked: string[]; unfit: ShiftUnfit[] };

export type PlanShiftInput = {
  activities: readonly ShiftActivity[];
  /** Nothing starting before this minute is moved, and nothing is moved to before it. */
  anchorMinute: number;
  /** Minutes to shift by; negative pulls items earlier (never before the anchor). */
  deltaMin: number;
  dayEndMinute?: number;
};

const NEVER_MOVE: readonly RoutineCategory[] = ["wake", "sleep", "work"];
const MOVABLE_STATUS: readonly ActivityStatus[] = ["upcoming", "paused"];
const LIVE_STATUS: readonly ActivityStatus[] = ["upcoming", "paused", "in_progress"];

const byStart = (a: ShiftActivity, b: ShiftActivity) =>
  a.plannedStartMinute - b.plannedStartMinute ||
  a.plannedEndMinute - b.plannedEndMinute ||
  a.id.localeCompare(b.id);

export function planShift({ activities, anchorMinute, deltaMin, dayEndMinute = 1439 }: PlanShiftInput): ShiftPlan {
  const pending = activities.filter(
    (a) => MOVABLE_STATUS.includes(a.status) && a.plannedStartMinute >= anchorMinute,
  );

  const locked = pending
    .filter((a) => a.isFixed || NEVER_MOVE.includes(a.category))
    .sort(byStart)
    .map((a) => a.id);

  if (deltaMin === 0) return { moves: [], locked, unfit: [] };

  const candidates = pending.filter((a) => !a.isFixed && !NEVER_MOVE.includes(a.category)).sort(byStart);

  // Fixed, non-background items (and the sleep marker) that moved items must not overlap.
  const obstacles = activities
    .filter(
      (a) =>
        LIVE_STATUS.includes(a.status) &&
        !isBackground(a.category) &&
        (a.isFixed || a.category === "sleep" || a.category === "wake"),
    )
    .map((a) => ({ start: a.plannedStartMinute, end: a.plannedEndMinute }));

  const sleepStarts = activities
    .filter((a) => a.category === "sleep" && LIVE_STATUS.includes(a.status))
    .map((a) => a.plannedStartMinute);
  const sleepStart = sleepStarts.length > 0 ? Math.min(...sleepStarts) : null;

  const moves: ShiftMove[] = [];
  const unfit: ShiftUnfit[] = [];
  let prevEnd = anchorMinute;

  for (const a of candidates) {
    const duration = a.plannedEndMinute - a.plannedStartMinute;
    let start = Math.max(a.plannedStartMinute + deltaMin, prevEnd);
    for (;;) {
      const hit = obstacles.find((o) => o.start < start + duration && o.end > start);
      if (!hit) break;
      start = hit.end;
    }
    const end = start + duration;

    let reason: string | null = null;
    if (end > dayEndMinute) {
      reason = "Would run past the end of the day";
    } else if (sleepStart !== null && a.plannedStartMinute < sleepStart && end > sleepStart) {
      reason = "Would run into the sleep marker";
    }
    if (reason) {
      unfit.push({ id: a.id, reason, suggestSkip: a.isOptional });
      continue;
    }

    prevEnd = end;
    if (start !== a.plannedStartMinute) {
      moves.push({
        id: a.id,
        fromStart: a.plannedStartMinute,
        fromEnd: a.plannedEndMinute,
        toStart: start,
        toEnd: end,
      });
    }
  }

  return { moves, locked, unfit };
}

/**
 * Minutes the day is running behind: the larger of how far an in-progress item has overrun its
 * planned end and how late the first upcoming item is. Work (background), sleep and optional
 * items are not counted: they are not something the user is "late" for. 0 when on time.
 */
export function detectDrift({
  activities,
  nowMinute,
}: {
  activities: readonly ShiftActivity[];
  nowMinute: number;
}): number {
  let drift = 0;
  for (const a of activities) {
    if (a.status === "in_progress") drift = Math.max(drift, nowMinute - a.plannedEndMinute);
  }
  const firstLate = activities
    .filter(
      (a) =>
        a.status === "upcoming" &&
        !a.isOptional &&
        !isBackground(a.category) &&
        a.category !== "sleep" &&
        a.plannedStartMinute < nowMinute,
    )
    .sort(byStart)[0];
  if (firstLate) drift = Math.max(drift, nowMinute - firstLate.plannedStartMinute);
  return Math.max(0, Math.round(drift));
}

/**
 * Default anchor for "Adjust day": now, or earlier when a shiftable item is already late
 * (its planned start has passed) so that item is included in the shift.
 */
export function defaultShiftAnchor(activities: readonly ShiftActivity[], nowMinute: number): number {
  let anchor = nowMinute;
  for (const a of activities) {
    if (
      MOVABLE_STATUS.includes(a.status) &&
      !a.isFixed &&
      !NEVER_MOVE.includes(a.category) &&
      a.plannedStartMinute < anchor
    ) {
      anchor = a.plannedStartMinute;
    }
  }
  return anchor;
}
