import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { getOpDef } from "./registry";
import { loadSnapshot } from "./snapshot";

export type ConflictView = {
  id: string;
  entity: string;
  entityId: string;
  /** The op name the client sent, e.g. "activity.complete". */
  name: string;
  clientPayload: Record<string, unknown>;
  serverSnapshot: Record<string, unknown>;
  detectedAt: string;
};

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export async function listConflicts(ctx: Ctx): Promise<ConflictView[]> {
  const rows = await db.syncConflict.findMany({
    where: { userId: ctx.userId, resolvedAt: null },
    orderBy: { detectedAt: "asc" },
  });
  return rows.map((r) => {
    const stored = asRecord(r.clientPayload);
    return {
      id: r.id,
      entity: r.entity,
      entityId: r.entityId,
      name: typeof stored.name === "string" ? stored.name : "unknown",
      clientPayload: asRecord(stored.payload),
      serverSnapshot: asRecord(r.serverSnapshot),
      detectedAt: r.detectedAt.toISOString(),
    };
  });
}

export const resolveConflictSchema = z.object({ id: z.uuid(), choice: z.enum(["server", "client"]) });
export type ResolveConflictInput = z.input<typeof resolveConflictSchema>;

/**
 * "server": keep what is saved, the client change is dropped (still stored on the resolved row).
 * "client": re-apply the client's payload against the row's *current* version. If the row changed again
 * in the meantime the conflict stays open (the ConflictError propagates). Both choices are audited.
 */
export async function resolveConflict(ctx: Ctx, raw: ResolveConflictInput): Promise<{ id: string; resolution: "kept_server" | "kept_client" }> {
  const { id, choice } = resolveConflictSchema.parse(raw);
  const row = await db.syncConflict.findFirst({ where: { id, userId: ctx.userId, resolvedAt: null } });
  if (!row) throw new NotFoundError("Conflict");

  if (choice === "client") {
    const stored = asRecord(row.clientPayload);
    const def = typeof stored.name === "string" ? getOpDef(stored.name) : undefined;
    if (!def) throw new InvalidInputError("This change can't be re-applied.");
    const fresh = await loadSnapshot(ctx.userId, row.entity, row.entityId);
    const payload = { ...asRecord(stored.payload), ...(typeof fresh?.version === "number" ? { baseVersion: fresh.version } : {}) };
    const parsed = def.schema.safeParse(payload);
    if (!parsed.success) throw parsed.error;
    await def.apply(ctx, payload);
  }

  const resolution = choice === "client" ? "kept_client" : "kept_server";
  await db.$transaction(async (tx) => {
    const res = await tx.syncConflict.updateMany({
      where: { id, userId: ctx.userId, resolvedAt: null },
      data: { resolvedAt: new Date(), resolution },
    });
    if (res.count === 0) return; // resolved concurrently: nothing more to record
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "sync_conflict",
      entityId: id,
      action: "conflict_resolved",
      before: { entity: row.entity, entityId: row.entityId, clientPayload: row.clientPayload, serverSnapshot: row.serverSnapshot },
      after: { resolution },
      actor: "user",
    });
  });
  return { id, resolution };
}

