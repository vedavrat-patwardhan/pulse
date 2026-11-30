import {
  DAY_MS,
  DEFAULT_RATE_LIMITS,
  MINUTE_MS,
  evaluateWindow,
  mostRestrictive,
  windowStart,
  type RateLimitConfig,
  type WindowDecision,
} from "../domain/rate-limit";
import { incrementWindow } from "../infrastructure/access-repository";

let override: RateLimitConfig | null = null;

/** Tests lower the limits with this; pass null to restore the defaults. */
export function setRateLimitConfig(config: RateLimitConfig | null): void {
  override = config;
}

export function getRateLimitConfig(): RateLimitConfig {
  return override ?? DEFAULT_RATE_LIMITS;
}

/**
 * Counts one request for the token in the per-minute and per-day fixed windows (Postgres upserts) and
 * says whether it may proceed. A request over the minute limit is not counted against the day.
 */
export async function consumeRateLimit(tokenId: string, now: Date = new Date()): Promise<WindowDecision> {
  const config = getRateLimitConfig();
  const minuteCount = await incrementWindow(`api:${tokenId}:min`, windowStart(now, MINUTE_MS));
  const minute = evaluateWindow(minuteCount, config.perMinute, now, MINUTE_MS);
  if (!minute.allowed) return minute;
  const dayCount = await incrementWindow(`api:${tokenId}:day`, windowStart(now, DAY_MS));
  return mostRestrictive(minute, evaluateWindow(dayCount, config.perDay, now, DAY_MS));
}
