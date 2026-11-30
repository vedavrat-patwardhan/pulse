import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const TOKEN_PREFIX = "pulse_pat_";
/** Characters of the token kept in plain text so the UI can tell tokens apart. */
export const DISPLAY_PREFIX_LENGTH = 12;
const SECRET_BYTES = 32;
/** 32 random bytes in base64url (no padding). */
const SECRET_LENGTH = 43;

/** A new token: `pulse_pat_` + 32 random bytes as base64url. Shown to the user once and never stored. */
export function generateToken(): string {
  return `${TOKEN_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
}

/** SHA-256 hex of the whole token. This is all that is stored. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function tokenPrefix(token: string): string {
  return token.slice(0, DISPLAY_PREFIX_LENGTH);
}

const SHAPE = new RegExp(`^${TOKEN_PREFIX}[A-Za-z0-9_-]{${SECRET_LENGTH}}$`);

/** Cheap shape check before touching the database. */
export function looksLikeToken(value: string): boolean {
  return SHAPE.test(value);
}

/** `Authorization: Bearer <token>` -> the token, or null. */
export function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer[ \t]+(\S+)$/i.exec(header.trim());
  return m?.[1] ?? null;
}

/** Constant-time comparison of two hex digests. */
export function hashesEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

export type TokenStatus = "active" | "revoked" | "expired";

export function tokenStatus(t: { revokedAt: Date | null; expiresAt: Date | null }, now: Date): TokenStatus {
  if (t.revokedAt) return "revoked";
  if (t.expiresAt && t.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}
