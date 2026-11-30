import { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, InvalidTransitionError, NotFoundError, mapDbError } from "@/lib/errors";
import type { OpEnvelope, OpResult } from "../envelope";
import { getOpDef } from "./registry";
import { loadSnapshot } from "./snapshot";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function zodMessage(err: ZodError): string {
  const issue = err.issues[0];
  const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
  return `${where}${issue?.message ?? "Invalid input."}`;
}

/** Errors that will never succeed on retry: the op is recorded as rejected. */
function rejectionOf(err: unknown): string | null {
  if (err instanceof ZodError) return zodMessage(err);
  if (err instanceof NotFoundError || err instanceof InvalidInputError || err instanceof InvalidTransitionError) {
    return err.message;
  }
  return null;
}

type Prior = { opId: string; userId: string; resultStatus: "applied" | "conflict" | "rejected"; entityId: string; resultVersion: number | null };

function replay(prior: Prior, userId: string): OpResult {
  // An opId recorded for someone else is never echoed back.
  if (prior.userId !== userId) return { opId: prior.opId, status: "rejected", error: "Unknown operation." };
  if (prior.resultStatus === "applied") {
    return { opId: prior.opId, status: "applied", entityId: prior.entityId, ...(prior.resultVersion != null ? { version: prior.resultVersion } : {}) };
  }
  // The conflict row is stored under the opId (see `record` below), so its id is derivable.
  if (prior.resultStatus === "conflict") return { opId: prior.opId, status: "conflict", conflictId: prior.opId };
  return { opId: prior.opId, status: "rejected", error: "This change was rejected earlier." };
}

async function record(
  ctx: Ctx,
  op: OpEnvelope,
  entity: string,
  entityId: string,
  resultStatus: "applied" | "conflict" | "rejected",
  resultVersion: number | null,
) {
  await db.syncMetadata.createMany({
    data: [{ opId: op.opId, userId: ctx.userId, deviceId: op.deviceId, entity, entityId, resultStatus, resultVersion }],
    skipDuplicates: true,
  });
}

async function applyOne(ctx: Ctx, op: OpEnvelope): Promise<OpResult> {
  const def = getOpDef(op.name);
  if (!def) {
    await record(ctx, op, op.entity.slice(0, 60), op.opId, "rejected", null);
    return { opId: op.opId, status: "rejected", error: `Unknown operation "${op.name}".` };
  }
  const payload = op.baseVersion !== undefined ? { ...op.payload, baseVersion: op.baseVersion } : op.payload;
  const parsed = def.schema.safeParse(payload);
  if (!parsed.success) {
    await record(ctx, op, def.entity, op.opId, "rejected", null);
    return { opId: op.opId, status: "rejected", error: zodMessage(parsed.error) };
  }
  try {
    const result = await def.apply(ctx, payload);
    const rawId = def.entityId(payload, result);
    const entityId = rawId && UUID_RE.test(rawId) ? rawId : op.opId;
    const version = (result as { version?: unknown } | null)?.version;
    const resultVersion = typeof version === "number" ? version : null;
    await record(ctx, op, def.entity, entityId, "applied", resultVersion);
    return { opId: op.opId, status: "applied", entityId, ...(resultVersion != null ? { version: resultVersion } : {}) };
  } catch (err) {
    if (err instanceof ConflictError) {
      const snapshot = await loadSnapshot(ctx.userId, err.entity, err.entityId);
      const clientPayload = JSON.parse(
        JSON.stringify({ name: op.name, payload: op.payload, baseVersion: op.baseVersion ?? null, deviceId: op.deviceId, createdAt: op.createdAt }),
      ) as Prisma.InputJsonValue;
      await db.$transaction([
        // The conflict row shares the opId so a replayed op can find it again.
        db.syncConflict.createMany({
          data: [
            {
              id: op.opId,
              userId: ctx.userId,
              entity: err.entity,
              entityId: err.entityId,
              clientPayload,
              serverSnapshot: (snapshot ?? {}) as Prisma.InputJsonValue,
            },
          ],
          skipDuplicates: true,
        }),
        db.syncMetadata.createMany({
          data: [
            {
              opId: op.opId,
              userId: ctx.userId,
              deviceId: op.deviceId,
              entity: def.entity,
              entityId: err.entityId,
              resultStatus: "conflict",
              resultVersion: err.currentVersion,
            },
          ],
          skipDuplicates: true,
        }),
      ]);
      return { opId: op.opId, status: "conflict", conflictId: op.opId };
    }
    const reason = rejectionOf(mapDbError(err));
    if (reason !== null) {
      await record(ctx, op, def.entity, op.opId, "rejected", null);
      return { opId: op.opId, status: "rejected", error: reason };
    }
    // Unexpected (database hiccup, ...): not recorded, so the client retries the same opId.
    console.error("[sync] unexpected error applying", op.name, err);
    return { opId: op.opId, status: "retry" };
  }
}

/**
 * Applies ops strictly in the given order, each idempotent by opId: a recorded op returns its stored
 * result without touching the data again. Ops are independent of each other: one that depends on a
 * rejected or conflicted op (e.g. set.log after a rejected session.start) simply runs on its own and is
 * rejected by its own validation (not found), never silently skipped or chained.
 */
export async function applyOps(ctx: Ctx, ops: readonly OpEnvelope[]): Promise<OpResult[]> {
  const prior = await db.syncMetadata.findMany({
    where: { opId: { in: ops.map((o) => o.opId) } },
    select: { opId: true, userId: true, resultStatus: true, entityId: true, resultVersion: true },
  });
  const known = new Map(prior.map((p) => [p.opId, p as Prior]));
  const results: OpResult[] = [];
  for (const op of ops) {
    const hit = known.get(op.opId);
    if (hit) {
      results.push(replay(hit, ctx.userId));
      continue;
    }
    const result = await applyOne(ctx, op);
    // A duplicate opId later in the same batch replays this result.
    if (result.status === "applied") {
      known.set(op.opId, { opId: op.opId, userId: ctx.userId, resultStatus: "applied", entityId: result.entityId, resultVersion: result.version ?? null });
    }
    results.push(result);
  }
  return results;
}
