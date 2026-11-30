import { z } from "zod";
import { InvalidInputError } from "./errors";

/** Optional client-captured instant (ISO datetime) for use cases that stamp a time. */
export const atSchema = z.iso.datetime({ offset: true }).optional();

export const AT_MAX_FUTURE_MS = 2 * 60_000;
export const AT_MAX_PAST_MS = 48 * 3_600_000;

/**
 * The instant a use case should stamp: the client's `at` when given (so offline replays keep the
 * real time), else `now`. Bounded: at most 2 minutes ahead and 48 hours behind `now`.
 */
export function resolveAt(at: string | Date | undefined | null, now: Date = new Date()): Date {
  if (at == null) return now;
  const d = at instanceof Date ? at : new Date(at);
  const t = d.getTime();
  if (Number.isNaN(t)) throw new InvalidInputError("Invalid time.");
  if (t > now.getTime() + AT_MAX_FUTURE_MS) throw new InvalidInputError("That time is in the future.");
  if (t < now.getTime() - AT_MAX_PAST_MS) throw new InvalidInputError("That time is more than 48 hours ago.");
  return d;
}
