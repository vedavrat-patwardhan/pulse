export type RateLimitConfig = { perMinute: number; perDay: number };

export const DEFAULT_RATE_LIMITS: RateLimitConfig = { perMinute: 60, perDay: 1000 };

export const MINUTE_MS = 60_000;
export const DAY_MS = 86_400_000;

/** Start of the fixed window containing `now`. */
export function windowStart(now: Date, windowMs: number): Date {
  return new Date(Math.floor(now.getTime() / windowMs) * windowMs);
}

export type WindowDecision = {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** When the window ends and the count starts again. */
  resetAt: Date;
  retryAfterSec: number;
};

/** `count` is the number of requests in the window including this one. */
export function evaluateWindow(count: number, limit: number, now: Date, windowMs: number): WindowDecision {
  const resetAt = new Date(windowStart(now, windowMs).getTime() + windowMs);
  return {
    allowed: count <= limit,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt,
    retryAfterSec: Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000)),
  };
}

/** The window that matters for the response: the one that blocked, else the one closer to its limit. */
export function mostRestrictive(minute: WindowDecision, day: WindowDecision): WindowDecision {
  if (!minute.allowed) return minute;
  if (!day.allowed) return day;
  return day.remaining < minute.remaining ? day : minute;
}

export function rateLimitHeaders(d: WindowDecision): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(d.limit),
    "X-RateLimit-Remaining": String(d.remaining),
    "X-RateLimit-Reset": String(Math.ceil(d.resetAt.getTime() / 1000)),
  };
  if (!d.allowed) headers["Retry-After"] = String(d.retryAfterSec);
  return headers;
}
