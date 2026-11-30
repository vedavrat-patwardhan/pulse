import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  DEFAULT_RATE_LIMITS,
  MINUTE_MS,
  evaluateWindow,
  mostRestrictive,
  rateLimitHeaders,
  windowStart,
} from "@/modules/api-access/domain/rate-limit";

const at = (iso: string) => new Date(iso);

describe("windowStart", () => {
  it("floors to the minute and to the UTC day", () => {
    expect(windowStart(at("2026-11-30T10:15:42.500Z"), MINUTE_MS).toISOString()).toBe("2026-11-30T10:15:00.000Z");
    expect(windowStart(at("2026-11-30T23:59:59.999Z"), DAY_MS).toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });

  it("is the same for every instant in a window and differs across the boundary", () => {
    const a = windowStart(at("2026-11-30T10:15:00.000Z"), MINUTE_MS).getTime();
    expect(windowStart(at("2026-11-30T10:15:59.999Z"), MINUTE_MS).getTime()).toBe(a);
    expect(windowStart(at("2026-11-30T10:16:00.000Z"), MINUTE_MS).getTime()).toBe(a + MINUTE_MS);
  });
});

describe("evaluateWindow", () => {
  const now = at("2026-11-30T10:15:30.000Z");

  it("allows up to the limit and blocks the next request", () => {
    expect(evaluateWindow(1, 60, now, MINUTE_MS)).toMatchObject({ allowed: true, remaining: 59, limit: 60 });
    expect(evaluateWindow(60, 60, now, MINUTE_MS)).toMatchObject({ allowed: true, remaining: 0 });
    expect(evaluateWindow(61, 60, now, MINUTE_MS)).toMatchObject({ allowed: false, remaining: 0 });
  });

  it("resets at the end of the window and tells the caller how long to wait", () => {
    const d = evaluateWindow(61, 60, now, MINUTE_MS);
    expect(d.resetAt.toISOString()).toBe("2026-11-30T10:16:00.000Z");
    expect(d.retryAfterSec).toBe(30);
  });

  it("never asks to retry in less than a second", () => {
    expect(evaluateWindow(61, 60, at("2026-11-30T10:15:59.999Z"), MINUTE_MS).retryAfterSec).toBe(1);
  });
});

describe("mostRestrictive and headers", () => {
  const now = at("2026-11-30T10:15:30.000Z");

  it("defaults to 60 a minute and 1000 a day", () => {
    expect(DEFAULT_RATE_LIMITS).toEqual({ perMinute: 60, perDay: 1000 });
  });

  it("prefers whichever window blocked, else the one with fewer left", () => {
    const min = evaluateWindow(10, 60, now, MINUTE_MS);
    const dayLow = evaluateWindow(995, 1000, now, DAY_MS);
    const dayBlocked = evaluateWindow(1001, 1000, now, DAY_MS);
    expect(mostRestrictive(min, dayLow)).toBe(dayLow);
    expect(mostRestrictive(min, dayBlocked)).toBe(dayBlocked);
    expect(mostRestrictive(evaluateWindow(61, 60, now, MINUTE_MS), dayBlocked).limit).toBe(60);
    expect(mostRestrictive(min, evaluateWindow(1, 1000, now, DAY_MS))).toBe(min);
  });

  it("writes X-RateLimit headers, and Retry-After only when blocked", () => {
    const ok = rateLimitHeaders(evaluateWindow(5, 60, now, MINUTE_MS));
    expect(ok).toEqual({ "X-RateLimit-Limit": "60", "X-RateLimit-Remaining": "55", "X-RateLimit-Reset": String(Date.parse("2026-11-30T10:16:00Z") / 1000) });
    const blocked = rateLimitHeaders(evaluateWindow(61, 60, now, MINUTE_MS));
    expect(blocked["Retry-After"]).toBe("30");
    expect(blocked["X-RateLimit-Remaining"]).toBe("0");
  });
});
