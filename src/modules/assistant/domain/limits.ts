import { DAILY_IMAGE_LIMIT, DAILY_MESSAGE_LIMIT } from "./constants";

// Per-user daily usage limits (fixed window over the user's local day).

export type LimitKind = "messages" | "images";
export const LIMITS: Record<LimitKind, number> = { messages: DAILY_MESSAGE_LIMIT, images: DAILY_IMAGE_LIMIT };

export type LimitDecision = { allowed: boolean; limit: number; remaining: number; retryAfterSec: number };

/** `count` is the usage in the window including the request being checked. */
export function evaluateDaily(count: number, limit: number, now: Date, windowEnd: Date): LimitDecision {
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec: Math.max(1, Math.ceil((windowEnd.getTime() - now.getTime()) / 1000)),
  };
}

/** Calm, specific copy for the 429 response and the chat notice. */
export function limitMessage(kind: LimitKind, retryAfterSec: number): string {
  const what = kind === "messages" ? `${LIMITS.messages} messages` : `${LIMITS.images} photos`;
  const hours = Math.ceil(retryAfterSec / 3600);
  const when = retryAfterSec <= 90 ? "in a minute" : retryAfterSec < 3600 ? `in ${Math.ceil(retryAfterSec / 60)} minutes` : `in about ${hours} hour${hours === 1 ? "" : "s"}`;
  return `You've used today's ${what} with Tempo. It starts fresh ${when}.`;
}
