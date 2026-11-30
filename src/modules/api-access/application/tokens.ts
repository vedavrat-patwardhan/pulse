import type { ApiToken } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { generateToken, hashToken, tokenPrefix, tokenStatus, type TokenStatus } from "../domain/token";
import { countActive, findOwn, insert, listByUser, markRevoked } from "../infrastructure/token-repository";
import {
  MAX_ACTIVE_TOKENS,
  createTokenSchema,
  tokenRefSchema,
  type CreateTokenInput,
  type TokenRefInput,
} from "../schemas";

/** What the UI may see of a token. Never the hash, never the secret. */
export type TokenView = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  rotatedFromId: string | null;
  status: TokenStatus;
};

export type CreatedToken = { token: TokenView; secret: string };

function toView(t: ApiToken, now: Date): TokenView {
  return {
    id: t.id,
    name: t.name,
    prefix: t.prefix,
    scopes: t.scopes,
    createdAt: t.createdAt.toISOString(),
    lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
    expiresAt: t.expiresAt?.toISOString() ?? null,
    revokedAt: t.revokedAt?.toISOString() ?? null,
    rotatedFromId: t.rotatedFromId,
    status: tokenStatus(t, now),
  };
}

const auditShape = (t: ApiToken) => ({ name: t.name, prefix: t.prefix, scopes: t.scopes, expiresAt: t.expiresAt });

/** Newest first. Includes revoked and expired tokens so the history stays visible. */
export async function listTokens(ctx: Ctx, now: Date = new Date()): Promise<TokenView[]> {
  return (await listByUser(db, ctx.userId)).map((t) => toView(t, now));
}

/** Creates a token. The secret is returned here and nowhere else: only its SHA-256 is stored. */
export async function createToken(ctx: Ctx, raw: CreateTokenInput, now: Date = new Date()): Promise<CreatedToken> {
  const input = createTokenSchema.parse(raw);
  const secret = generateToken();
  const expiresAt = input.expiresInDays === null ? null : new Date(now.getTime() + input.expiresInDays * 86_400_000);
  const row = await db.$transaction(async (tx) => {
    if ((await countActive(tx, ctx.userId, now)) >= MAX_ACTIVE_TOKENS) {
      throw new InvalidInputError(`You can have at most ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`);
    }
    const created = await insert(tx, {
      userId: ctx.userId,
      name: input.name,
      prefix: tokenPrefix(secret),
      tokenHash: hashToken(secret),
      scopes: input.scopes,
      expiresAt,
    });
    await writeAudit(tx, { userId: ctx.userId, entity: "api_token", entityId: created.id, action: "token_create", after: auditShape(created), actor: "user" });
    return created;
  });
  return { token: toView(row, now), secret };
}

/** Revokes a token for good. Revoking one that is already revoked changes nothing. */
export async function revokeToken(ctx: Ctx, raw: TokenRefInput, now: Date = new Date()): Promise<TokenView> {
  const { id } = tokenRefSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const existing = await findOwn(tx, ctx.userId, id);
    if (!existing) throw new NotFoundError("Token");
    if ((await markRevoked(tx, ctx.userId, id, now)) > 0) {
      await writeAudit(tx, { userId: ctx.userId, entity: "api_token", entityId: id, action: "token_revoke", before: auditShape(existing), actor: "user" });
    }
    return toView((await findOwn(tx, ctx.userId, id))!, now);
  });
}

/** A fresh token with the same name, scopes and expiry; the old one is revoked in the same transaction. */
export async function rotateToken(ctx: Ctx, raw: TokenRefInput, now: Date = new Date()): Promise<CreatedToken> {
  const { id } = tokenRefSchema.parse(raw);
  const secret = generateToken();
  const row = await db.$transaction(async (tx) => {
    const old = await findOwn(tx, ctx.userId, id);
    if (!old || tokenStatus(old, now) !== "active") throw new NotFoundError("Token");
    await markRevoked(tx, ctx.userId, id, now);
    const created = await insert(tx, {
      userId: ctx.userId,
      name: old.name,
      prefix: tokenPrefix(secret),
      tokenHash: hashToken(secret),
      scopes: old.scopes,
      expiresAt: old.expiresAt,
      rotatedFromId: old.id,
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "api_token",
      entityId: created.id,
      action: "token_rotate",
      before: { id: old.id, ...auditShape(old) },
      after: { id: created.id, ...auditShape(created) },
      actor: "user",
    });
    return created;
  });
  return { token: toView(row, now), secret };
}
