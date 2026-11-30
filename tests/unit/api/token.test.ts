import { describe, expect, it } from "vitest";
import { API_SCOPES, hasScope, isScope } from "@/modules/api-access/domain/scopes";
import {
  bearerToken,
  generateToken,
  hashToken,
  hashesEqual,
  looksLikeToken,
  tokenPrefix,
  tokenStatus,
} from "@/modules/api-access/domain/token";

describe("token generation", () => {
  it("is pulse_pat_ plus 32 random bytes as base64url", () => {
    const t = generateToken();
    expect(t.startsWith("pulse_pat_")).toBe(true);
    expect(t).toMatch(/^pulse_pat_[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(t.slice("pulse_pat_".length), "base64url")).toHaveLength(32);
    expect(looksLikeToken(t)).toBe(true);
  });

  it("is different every time", () => {
    expect(new Set(Array.from({ length: 50 }, generateToken)).size).toBe(50);
  });

  it("keeps the first 12 characters as the display prefix", () => {
    const t = generateToken();
    expect(tokenPrefix(t)).toBe(t.slice(0, 12));
    expect(tokenPrefix(t)).toHaveLength(12);
  });

  it("rejects things that are not tokens before any lookup", () => {
    expect(looksLikeToken("")).toBe(false);
    expect(looksLikeToken("pulse_pat_short")).toBe(false);
    expect(looksLikeToken(`pulse_pat_${"a".repeat(44)}`)).toBe(false);
    expect(looksLikeToken(`other_pat_${"a".repeat(43)}`)).toBe(false);
    expect(looksLikeToken(`pulse_pat_${"!".repeat(43)}`)).toBe(false);
  });
});

describe("token hashing", () => {
  it("is SHA-256 hex, deterministic, and never contains the token", () => {
    const t = generateToken();
    const h = hashToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).toBe(h);
    expect(h).not.toContain(t.slice(10));
  });

  it("matches the known SHA-256 of a fixed input", () => {
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("compares digests in constant time and rejects different lengths", () => {
    const h = hashToken("x");
    expect(hashesEqual(h, h)).toBe(true);
    expect(hashesEqual(h, hashToken("y"))).toBe(false);
    expect(hashesEqual(h, h.slice(1))).toBe(false);
  });
});

describe("bearerToken", () => {
  it("reads the Authorization header", () => {
    expect(bearerToken("Bearer abc")).toBe("abc");
    expect(bearerToken("bearer abc")).toBe("abc");
    expect(bearerToken("Bearer   abc  ")).toBe("abc");
  });

  it("rejects other schemes and junk", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken("")).toBeNull();
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken("Bearer a b")).toBeNull();
  });
});

describe("tokenStatus", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  it("is active until revoked or expired", () => {
    expect(tokenStatus({ revokedAt: null, expiresAt: null }, now)).toBe("active");
    expect(tokenStatus({ revokedAt: null, expiresAt: new Date("2026-12-01T00:00:00Z") }, now)).toBe("active");
    expect(tokenStatus({ revokedAt: null, expiresAt: new Date("2026-11-30T10:00:00Z") }, now)).toBe("expired");
    expect(tokenStatus({ revokedAt: new Date("2026-11-01T00:00:00Z"), expiresAt: null }, now)).toBe("revoked");
  });

  it("reports revoked even when also expired", () => {
    expect(tokenStatus({ revokedAt: new Date("2026-11-01T00:00:00Z"), expiresAt: new Date("2026-11-02T00:00:00Z") }, now)).toBe("revoked");
  });
});

describe("scopes", () => {
  it("lists the six read scopes", () => {
    expect([...API_SCOPES]).toEqual(["read:summary", "read:daily", "read:training", "read:nutrition", "read:measurements", "read:reports"]);
    expect(isScope("read:daily")).toBe(true);
    expect(isScope("write:daily")).toBe(false);
  });

  it("allows a route only with its scope", () => {
    expect(hasScope(["read:summary"], "read:summary")).toBe(true);
    expect(hasScope(["read:summary"], "read:daily")).toBe(false);
    expect(hasScope([], "read:summary")).toBe(false);
  });
});
