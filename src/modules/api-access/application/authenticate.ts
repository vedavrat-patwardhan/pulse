import type { Ctx } from "@/lib/context";
import { bearerToken, hashToken, hashesEqual, looksLikeToken, tokenStatus } from "../domain/token";
import { findByHash, touchLastUsed } from "../infrastructure/token-repository";

const DEFAULT_TZ = "Asia/Kolkata";

export type AuthenticatedToken = { id: string; scopes: string[]; ctx: Ctx };
export type AuthResult = { ok: true; token: AuthenticatedToken } | { ok: false };

/**
 * `Authorization: Bearer pulse_pat_...` -> the token's owner. A missing header, a malformed token, an
 * unknown, revoked or expired token all give the same `{ ok: false }`, so a caller cannot tell them apart.
 */
export async function authenticate(request: Request, now: Date = new Date()): Promise<AuthResult> {
  const presented = bearerToken(request.headers.get("authorization"));
  if (!presented || !looksLikeToken(presented)) return { ok: false };
  const hash = hashToken(presented);
  const row = await findByHash(hash);
  if (!row || !hashesEqual(row.tokenHash, hash) || tokenStatus(row, now) !== "active") return { ok: false };
  await touchLastUsed(row.id, now);
  return {
    ok: true,
    token: { id: row.id, scopes: row.scopes, ctx: { userId: row.userId, tz: row.user.settings?.timezone ?? DEFAULT_TZ } },
  };
}
