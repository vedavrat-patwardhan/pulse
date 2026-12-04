import { InvalidInputError, InvalidTransitionError } from "@/lib/errors";
import { durationMinutes, plannedToInstant } from "@/lib/time";

// Pure activity state machine (docs/04 screen 4):
//   upcoming -> in_progress <-> paused -> completed
//   upcoming | in_progress | paused -> skipped
//   completed | skipped -> upcoming (reopen)
// "Rescheduled" is NOT a status: it is the `rescheduledCount` attribute, allowed while
// upcoming or paused.

export type ActivityStatus = "upcoming" | "in_progress" | "paused" | "completed" | "skipped";

export type ActivityEventType =
  | "started"
  | "paused"
  | "resumed"
  | "completed"
  | "skipped"
  | "rescheduled"
  | "reopened"
  | "time_corrected"
  | "note";

export type ActivityEventReason = "late_wake" | "overran" | "manual";

export type TransitionAction =
  | "start"
  | "pause"
  | "resume"
  | "complete"
  | "completeNow"
  | "skip"
  | "reopen";

export const ALLOWED_FROM: Record<TransitionAction, readonly ActivityStatus[]> = {
  start: ["upcoming"],
  pause: ["in_progress"],
  resume: ["paused"],
  complete: ["in_progress", "paused"],
  completeNow: ["upcoming"],
  skip: ["upcoming", "in_progress", "paused"],
  reopen: ["completed", "skipped"],
};

export const RESCHEDULABLE_FROM: readonly ActivityStatus[] = ["upcoming", "paused"];

export function canTransition(status: ActivityStatus, action: TransitionAction): boolean {
  return ALLOWED_FROM[action].includes(status);
}

/** Actions the UI may offer for a status. */
export function allowedActions(status: ActivityStatus): TransitionAction[] {
  return (Object.keys(ALLOWED_FROM) as TransitionAction[]).filter((a) => canTransition(status, a));
}

export type TransitionActivity = {
  status: ActivityStatus;
  plannedStartMinute: number;
  plannedEndMinute: number;
  actualStartAt: Date | null;
  actualEndAt: Date | null;
  pausedMs: number;
  actualDurationMin: number | null;
  durationOverridden: boolean;
  rescheduledCount: number;
};

/** Columns a transition changes (apply as-is to the activity row). */
export type ActivityPatch = Partial<{
  status: ActivityStatus;
  actualStartAt: Date | null;
  actualEndAt: Date | null;
  pausedMs: number;
  actualDurationMin: number | null;
  durationOverridden: boolean;
  plannedStartMinute: number;
  plannedEndMinute: number;
  rescheduledCount: number;
}>;

export type TransitionEvent = {
  type: ActivityEventType;
  at: Date;
  fromStartMinute?: number;
  toStartMinute?: number;
  fromEndMinute?: number;
  toEndMinute?: number;
  reason?: ActivityEventReason;
  payload?: Record<string, unknown>;
};

export type TransitionResult = { patch: ActivityPatch; event: TransitionEvent };

/** The scheduled window can be recorded once the whole activity is in the past. */
export function plannedCompletionWindow(
  activity: Pick<TransitionActivity, "status" | "plannedStartMinute" | "plannedEndMinute">,
  date: string,
  tz: string,
  now: Date,
) {
  if (activity.status !== "upcoming") return null;
  const end = plannedToInstant(date, activity.plannedEndMinute, tz);
  if (end > now) return null;
  const start = plannedToInstant(date, activity.plannedStartMinute, tz);
  return start <= end ? { start, end } : null;
}

/** A completed event reported after the fact. An unknown end stays unknown. */
export function recordedCompletion(start: Date, end: Date | null, now: Date, mode: "logged" | "planned" = "logged") {
  if (start > now || (end && (end < start || end > now || (mode === "logged" && end.getTime() - start.getTime() > 86_400_000)))) {
    throw new InvalidInputError("Choose valid times that have already passed.");
  }
  return {
    patch: {
      status: "completed",
      actualStartAt: start,
      actualEndAt: end,
      actualDurationMin: end ? durationMinutes(start, end, 0) : null,
      pausedMs: 0,
      durationOverridden: false,
    },
    event: { type: "completed", at: end ?? start, payload: { mode } },
  } satisfies TransitionResult;
}

export type TransitionOptions = {
  now: Date;
  /** When the current pause began (from the latest `paused` event's payload). Needed to account paused time. */
  pausedAt?: Date | null;
  /** completeNow: how long the activity took; defaults to the planned duration. */
  durationMin?: number | null;
  /** completeNow: local midnight instant of the plan day; actualStart is clamped to not precede it. */
  dayStart?: Date | null;
  /** skip: free-text reason stored in the event payload. */
  reason?: string | null;
};

function guard(action: TransitionAction, status: ActivityStatus): void {
  if (!canTransition(status, action)) throw new InvalidTransitionError(action, status);
}

function pausedSince(pausedAt: Date | null | undefined, now: Date): number {
  if (!pausedAt) return 0;
  return Math.max(0, now.getTime() - pausedAt.getTime());
}

const CLEARED_ACTUALS: ActivityPatch = {
  actualStartAt: null,
  actualEndAt: null,
  pausedMs: 0,
  actualDurationMin: null,
  durationOverridden: false,
};

/** Applies a state-machine action. Returns the row patch and the event to append, or throws InvalidTransitionError. */
export function transition(
  action: TransitionAction,
  activity: TransitionActivity,
  opts: TransitionOptions,
): TransitionResult {
  guard(action, activity.status);
  const { now } = opts;

  switch (action) {
    case "start":
      return {
        patch: { status: "in_progress", actualStartAt: now, actualEndAt: null, pausedMs: 0 },
        event: { type: "started", at: now },
      };

    case "pause":
      return {
        patch: { status: "paused" },
        event: { type: "paused", at: now, payload: { pausedAt: now.toISOString() } },
      };

    case "resume": {
      const added = pausedSince(opts.pausedAt, now);
      return {
        patch: { status: "in_progress", pausedMs: activity.pausedMs + added },
        event: { type: "resumed", at: now, payload: { pausedMs: added } },
      };
    }

    case "complete": {
      const added = activity.status === "paused" ? pausedSince(opts.pausedAt, now) : 0;
      const pausedMs = activity.pausedMs + added;
      const start = activity.actualStartAt ?? now;
      const patch: ActivityPatch = {
        status: "completed",
        actualStartAt: start,
        actualEndAt: now,
        pausedMs,
      };
      if (!activity.durationOverridden) patch.actualDurationMin = durationMinutes(start, now, pausedMs);
      return { patch, event: { type: "completed", at: now, payload: { pausedMs } } };
    }

    case "completeNow": {
      const planned = Math.max(1, activity.plannedEndMinute - activity.plannedStartMinute);
      const requested = opts.durationMin ?? planned;
      if (!Number.isFinite(requested) || requested <= 0) {
        throw new InvalidInputError("Duration must be greater than zero.");
      }
      let start = new Date(now.getTime() - requested * 60_000);
      // Clamp to the plan day's start, but never past `now` (a future day's start would break end >= start).
      if (opts.dayStart && start.getTime() < opts.dayStart.getTime() && opts.dayStart.getTime() <= now.getTime()) {
        start = opts.dayStart;
      }
      return {
        patch: {
          status: "completed",
          actualStartAt: start,
          actualEndAt: now,
          pausedMs: 0,
          actualDurationMin: durationMinutes(start, now, 0),
          durationOverridden: false,
        },
        event: { type: "completed", at: now, payload: { mode: "now", requestedDurationMin: requested } },
      };
    }

    case "skip":
      return {
        patch: { status: "skipped", ...CLEARED_ACTUALS },
        event: {
          type: "skipped",
          at: now,
          payload: { from: activity.status, ...(opts.reason ? { reason: opts.reason } : {}) },
        },
      };

    case "reopen":
      return {
        patch: { status: "upcoming", ...CLEARED_ACTUALS },
        event: { type: "reopened", at: now, payload: { from: activity.status } },
      };
  }
}

export type RescheduleInput = {
  startMinute: number;
  endMinute: number;
  reason: ActivityEventReason;
  now: Date;
};

/** Moves the planned window of an upcoming/paused activity and bumps `rescheduledCount`. */
export function reschedule(activity: TransitionActivity, input: RescheduleInput): TransitionResult {
  if (!RESCHEDULABLE_FROM.includes(activity.status)) {
    throw new InvalidTransitionError("reschedule", activity.status);
  }
  const { startMinute, endMinute } = input;
  if (!Number.isInteger(startMinute) || !Number.isInteger(endMinute) || startMinute < 0 || endMinute > 2879) {
    throw new InvalidInputError("Times must be whole minutes between 00:00 and the end of the next day.");
  }
  if (endMinute <= startMinute) throw new InvalidInputError("End must be after start.");
  return {
    patch: {
      plannedStartMinute: startMinute,
      plannedEndMinute: endMinute,
      rescheduledCount: activity.rescheduledCount + 1,
    },
    event: {
      type: "rescheduled",
      at: input.now,
      fromStartMinute: activity.plannedStartMinute,
      toStartMinute: startMinute,
      fromEndMinute: activity.plannedEndMinute,
      toEndMinute: endMinute,
      reason: input.reason,
    },
  };
}
