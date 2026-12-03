import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { todayIn } from "@/lib/time";
import { generateToken, hashToken, tokenPrefix } from "@/modules/api-access/domain/token";
import { countActive, insert } from "@/modules/api-access/infrastructure/token-repository";
import { MAX_ACTIVE_TOKENS } from "@/modules/api-access/schemas";
import { listWorkoutFlows } from "@/modules/training/application/coach";
import { getScheduledSession } from "@/modules/training/application/programme";
import { flowSegments, readFlow } from "@/modules/training/domain/flow";

const PAIR_SCOPE = "wear:pair";
export const WORKOUT_SCOPE = "wear:workout";
export const REMINDER_SCOPE = "wear:reminders";
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PAIR_MS = 10 * 60_000;
const DEVICE_MS = 90 * 86_400_000;

export const pairingSchema = z.object({
  code: z.string().max(28).transform((value) => value.toUpperCase().replace(/[ -]/g, ""))
    .pipe(z.string().regex(/^[0-9A-HJKMNP-TV-Z]{12}$/)),
});
const codeHash = (code: string) => hashToken(`pulse:wear:pair:${code}`);

export async function issuePairingCode(ctx: Ctx, now = new Date()) {
  const code = Array.from(randomBytes(12), (byte) => CODE_ALPHABET[byte & 31]).join("");
  const expiresAt = new Date(now.getTime() + PAIR_MS);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.userId}:wear`}))`;
    await tx.apiToken.deleteMany({ where: { userId: ctx.userId, scopes: { has: PAIR_SCOPE } } });
    if ((await countActive(tx, ctx.userId, now)) >= MAX_ACTIVE_TOKENS) {
      throw new InvalidInputError("Revoke an unused device or API token before adding another watch.");
    }
    await insert(tx, {
      userId: ctx.userId, name: "Wear OS pairing code", prefix: "Wear pairing",
      tokenHash: codeHash(code), scopes: [PAIR_SCOPE], expiresAt,
    });
  });
  return { code: `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`, expiresAt: expiresAt.toISOString() };
}

export async function redeemPairingCode(code: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    const pair = await tx.apiToken.findUnique({
      where: { tokenHash: codeHash(code) },
      select: { id: true, userId: true },
    });
    if (!pair) return null;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${pair.userId}:wear`}))`;
    const used = await tx.apiToken.deleteMany({
      where: { id: pair.id, scopes: { has: PAIR_SCOPE }, expiresAt: { gt: now }, revokedAt: null },
    });
    if (!used.count) return null;
    if ((await countActive(tx, pair.userId, now)) >= MAX_ACTIVE_TOKENS) return null;
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + DEVICE_MS);
    const device = await insert(tx, {
      userId: pair.userId, name: "Wear OS watch", prefix: tokenPrefix(token),
      tokenHash: hashToken(token), scopes: [WORKOUT_SCOPE, REMINDER_SCOPE], expiresAt,
    });
    await writeAudit(tx, {
      userId: pair.userId, entity: "api_token", entityId: device.id, action: "token_create", actor: "user",
      after: { name: device.name, scopes: device.scopes, expiresAt },
    });
    return { token, expiresAt: expiresAt.toISOString() };
  });
}

export function listWatches(ctx: Ctx) {
  return db.apiToken.findMany({
    where: { userId: ctx.userId, scopes: { has: WORKOUT_SCOPE }, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, expiresAt: true, createdAt: true },
  });
}

export async function verifyOwnWatch(ctx: Ctx, rawId: string) {
  const id = z.uuid().parse(rawId);
  const watch = await db.apiToken.findFirst({ where: { id, userId: ctx.userId, scopes: { has: WORKOUT_SCOPE } }, select: { id: true } });
  if (!watch) throw new NotFoundError("Watch");
  return watch.id;
}

export async function getWatchWorkouts(ctx: Ctx) {
  const date = todayIn(ctx.tz);
  const [scheduled, saved] = await Promise.all([getScheduledSession(ctx, date), listWorkoutFlows(ctx)]);
  const today = readFlow(scheduled?.prescription ?? scheduled?.template.prescription);
  function view(id: string, flow: Parameters<typeof flowSegments>[0], caption: string) {
    return {
      id, title: flow.name, caption,
      steps: flowSegments(flow).map((segment) => ({
        name: segment.type === "rest" ? "Rest" : segment.step.name,
        seconds: segment.durationSec ?? 0,
        reps: segment.type === "work" ? segment.step.reps ?? 0 : 0,
        rest: segment.type === "rest",
      })),
    };
  }
  return {
    date,
    workouts: [
      ...(today && scheduled ? [view(scheduled.template.id, today, "Today’s programme")] : []),
      ...saved.slice(0, 15).map(({ id, flow }) => view(id, flow, "Saved workout")),
    ],
  };
}
