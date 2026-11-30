// One chat turn must finish inside the host's function limit (about 26 s). Pure decisions over elapsed time.

import { TURN_ABORT_MS, TURN_START_DEADLINE_MS } from "./constants";

export type TurnBudget = { startDeadlineMs: number; abortMs: number };
export const DEFAULT_BUDGET: TurnBudget = { startDeadlineMs: TURN_START_DEADLINE_MS, abortMs: TURN_ABORT_MS };

/** A new model call may start only while the turn is younger than the start deadline. */
export const canStartModelCall = (elapsedMs: number, b: TurnBudget = DEFAULT_BUDGET) => elapsedMs < b.startDeadlineMs;

/** How long a model call that starts now may run before it is aborted (never negative). */
export const callTimeoutMs = (elapsedMs: number, b: TurnBudget = DEFAULT_BUDGET) => Math.max(0, b.abortMs - elapsedMs);

/** The reply when the model finished its turn without writing any text: what the tools reported, or a polite nudge. */
export function composeEmptyReplySummary(lines: readonly ToolOutcomeLine[]): string {
  const done = lines.filter((l) => l.ok && l.changed).map((l) => sentence(l.summary));
  const failed = lines.filter((l) => !l.ok).map((l) => sentence(l.summary));
  const parts: string[] = [];
  if (done.length > 0) parts.push(`Done. ${done.join(". ")}.`);
  if (failed.length > 0) parts.push(`Couldn't finish: ${failed.join("; ")}.`);
  if (parts.length > 0) return parts.join(" ");
  return lines.length > 0 ? "I checked, but I have nothing to add. Tell me what you'd like me to do." : "I couldn't come up with a reply. Could you say that another way?";
}

export type ToolOutcomeLine = { ok: boolean; summary: string; changed: boolean };

const sentence = (s: string) => s.trim().replace(/[.\s]+$/, "");

/**
 * The reply Tempo gives when the time ran out before the model could write one: built only from what the
 * tools actually reported this turn, so it never claims anything that did not happen.
 */
export function composeTruncatedSummary(lines: readonly ToolOutcomeLine[]): string {
  const done = lines.filter((l) => l.ok && l.changed).map((l) => sentence(l.summary));
  const failed = lines.filter((l) => !l.ok).map((l) => sentence(l.summary));
  const parts: string[] = [];
  if (done.length > 0) parts.push(`Done. ${done.join(". ")}.`);
  if (failed.length > 0) parts.push(`Couldn't finish: ${failed.join("; ")}.`);
  if (parts.length === 0) return "I ran out of time before I could finish, and nothing was changed. Please ask again.";
  parts.push(done.length > 0 ? "I ran out of time for a longer reply, but the changes are saved." : "I ran out of time to try again.");
  return parts.join(" ");
}
