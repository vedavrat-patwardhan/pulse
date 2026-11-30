import { InvalidInputError, InvalidTransitionError } from "@/lib/errors";

// Session state machine: in_progress -> completed | abandoned, with pause/resume inside in_progress.
// The schema has no "paused" status, so a pause is `pausedAt != null` (kept in the prescription JSON).

export type SessionStatus = "in_progress" | "completed" | "abandoned";
export type SessionAction = "pause" | "resume" | "finish" | "abandon";

export type SessionState = {
  status: SessionStatus;
  startedAt: Date;
  endedAt: Date | null;
  pausedMs: number;
  pausedAt: Date | null;
};

export type SessionPatch = Partial<Pick<SessionState, "status" | "endedAt" | "pausedMs" | "pausedAt">>;

export const isPaused = (s: Pick<SessionState, "status" | "pausedAt">) => s.status === "in_progress" && s.pausedAt != null;

export function canSessionTransition(s: SessionState, action: SessionAction): boolean {
  if (s.status !== "in_progress") return false;
  if (action === "pause") return s.pausedAt == null;
  if (action === "resume") return s.pausedAt != null;
  return true;
}

/** Returns the columns to change. Finishing or abandoning while paused folds the open pause in. */
export function transitionSession(action: SessionAction, s: SessionState, now: Date): SessionPatch {
  if (!canSessionTransition(s, action)) {
    const from = s.status === "in_progress" ? (s.pausedAt ? "paused" : "in_progress") : s.status;
    throw new InvalidTransitionError(action, from);
  }
  const openPause = s.pausedAt ? Math.max(0, now.getTime() - s.pausedAt.getTime()) : 0;
  switch (action) {
    case "pause":
      return { pausedAt: now };
    case "resume":
      return { pausedAt: null, pausedMs: s.pausedMs + openPause };
    case "finish":
    case "abandon": {
      if (now.getTime() < s.startedAt.getTime()) throw new InvalidInputError("A session can't end before it started.");
      return {
        status: action === "finish" ? "completed" : "abandoned",
        endedAt: now,
        pausedAt: null,
        pausedMs: s.pausedMs + openPause,
      };
    }
  }
}

/** Active (unpaused) seconds between start and `end`/`now`. */
export function activeSeconds(s: Pick<SessionState, "startedAt" | "endedAt" | "pausedMs" | "pausedAt">, now: Date): number {
  const end = s.endedAt ?? now;
  const open = s.endedAt == null && s.pausedAt ? Math.max(0, now.getTime() - s.pausedAt.getTime()) : 0;
  return Math.max(0, Math.round((end.getTime() - s.startedAt.getTime() - s.pausedMs - open) / 1000));
}
