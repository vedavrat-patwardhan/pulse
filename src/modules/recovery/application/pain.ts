import type { PainLog } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { fromDbDate, toDbDate } from "@/lib/local-date";
import { localDayBounds, todayIn } from "@/lib/time";
import {
  evaluatePainWarnings,
  filterRunGuardPain,
  PAIN_WINDOW_DAYS,
  type PainEntry,
  type PainSide,
  type PainWarning,
} from "../domain/pain";
import { findPain, findPainAnyState, listPainRows } from "../infrastructure/recovery-repository";
import {
  listPainSchema,
  logPainSchema,
  painRefSchema,
  updatePainSchema,
  type ListPainInput,
  type LogPainInput,
  type PainRefInput,
  type UpdatePainInput,
} from "../schemas";

export type PainRecord = {
  id: string;
  occurredAt: string;
  localDate: string;
  bodyArea: string;
  side: PainSide;
  intensity: number;
  type: string;
  trigger: string | null;
  trainingSessionId: string | null;
  trainingSession: { id: string; kind: string; localDate: string } | null;
  durationMin: number | null;
  affectsMovement: boolean;
  resolvedAt: string | null;
  notes: string | null;
  version: number;
};

type PainRow = PainLog & { trainingSession?: { id: string; kind: string; localDate: Date } | null };

function toRecord(row: PainRow): PainRecord {
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    localDate: fromDbDate(row.localDate),
    bodyArea: row.bodyArea,
    side: row.side,
    intensity: row.intensity,
    type: row.type,
    trigger: row.trigger,
    trainingSessionId: row.trainingSessionId,
    trainingSession: row.trainingSession
      ? { id: row.trainingSession.id, kind: row.trainingSession.kind, localDate: fromDbDate(row.trainingSession.localDate) }
      : null,
    durationMin: row.durationMin,
    affectsMovement: row.affectsMovement,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    notes: row.notes,
    version: row.version,
  };
}

const toEntry = (r: PainLog): PainEntry => ({
  id: r.id,
  bodyArea: r.bodyArea,
  side: r.side,
  intensity: r.intensity,
  occurredAt: r.occurredAt,
  affectsMovement: r.affectsMovement,
  resolvedAt: r.resolvedAt,
});

async function assertOwnSession(ctx: Ctx, id: string | null | undefined) {
  if (!id) return;
  const s = await db.trainingSession.findFirst({ where: { id, userId: ctx.userId }, select: { id: true } });
  if (!s) throw new InvalidInputError("That training session wasn't found.");
}

/** Append-only log of a pain episode. A retry with the same client id returns the existing row. */
export async function logPain(ctx: Ctx, raw: LogPainInput): Promise<PainRecord> {
  const input = logPainSchema.parse(raw);
  const occurredAt = input.occurredAt ?? new Date();
  if (occurredAt.getTime() > Date.now() + 5 * 60_000) throw new InvalidInputError("Pain can't be logged in the future.");
  await assertOwnSession(ctx, input.trainingSessionId);

  const existing = await findPainAnyState(db, ctx.userId, input.id);
  if (existing) return toRecord(existing);

  const row = await db.painLog.create({
    data: {
      id: input.id,
      userId: ctx.userId,
      occurredAt,
      localDate: toDbDate(todayIn(ctx.tz, occurredAt)),
      bodyArea: input.bodyArea,
      side: input.side,
      intensity: input.intensity,
      type: input.type,
      trigger: input.trigger ?? null,
      trainingSessionId: input.trainingSessionId ?? null,
      durationMin: input.durationMin ?? null,
      affectsMovement: input.affectsMovement,
      notes: input.notes || null,
    },
  });
  return toRecord(row);
}

export async function updatePain(ctx: Ctx, raw: UpdatePainInput): Promise<PainRecord> {
  const input = updatePainSchema.parse(raw);
  await assertOwnSession(ctx, input.trainingSessionId);
  const row = await db.$transaction(async (tx) => {
    const before = await findPain(tx, ctx.userId, input.id);
    if (!before) throw new NotFoundError("PainLog");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("PainLog", before.id, before.version);
    }
    const occurredAt = input.occurredAt ?? before.occurredAt;
    const res = await tx.painLog.updateMany({
      where: { id: before.id, userId: ctx.userId, version: before.version },
      data: {
        occurredAt,
        localDate: toDbDate(todayIn(ctx.tz, occurredAt)),
        bodyArea: input.bodyArea,
        side: input.side,
        intensity: input.intensity,
        type: input.type,
        trigger: input.trigger ?? null,
        trainingSessionId: input.trainingSessionId ?? null,
        durationMin: input.durationMin ?? null,
        affectsMovement: input.affectsMovement,
        notes: input.notes || null,
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("PainLog", before.id, before.version + 1);
    const after = await tx.painLog.findFirstOrThrow({ where: { id: before.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: "pain_log", entityId: before.id, action: "update", before, after, actor: "user" });
    return after;
  });
  return toRecord(row);
}

/** Marks an episode resolved so it stops feeding warnings. */
export async function resolvePain(ctx: Ctx, raw: PainRefInput): Promise<PainRecord> {
  const input = painRefSchema.parse(raw);
  const row = await db.$transaction(async (tx) => {
    const before = await findPain(tx, ctx.userId, input.id);
    if (!before) throw new NotFoundError("PainLog");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("PainLog", before.id, before.version);
    }
    const res = await tx.painLog.updateMany({
      where: { id: before.id, userId: ctx.userId, version: before.version },
      data: { resolvedAt: before.resolvedAt ?? new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("PainLog", before.id, before.version + 1);
    const after = await tx.painLog.findFirstOrThrow({ where: { id: before.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: "pain_log", entityId: before.id, action: "update", before, after, actor: "user" });
    return after;
  });
  return toRecord(row);
}

export async function deletePain(ctx: Ctx, raw: PainRefInput): Promise<{ id: string }> {
  const input = painRefSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const before = await findPain(tx, ctx.userId, input.id);
    if (!before) throw new NotFoundError("PainLog");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("PainLog", before.id, before.version);
    }
    await tx.painLog.updateMany({
      where: { id: before.id, userId: ctx.userId },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, { userId: ctx.userId, entity: "pain_log", entityId: before.id, action: "delete", before, actor: "user" });
  });
  return { id: input.id };
}

/** Newest first. `from`/`to` are local dates (inclusive). */
export async function listPain(ctx: Ctx, raw: ListPainInput = {}): Promise<PainRecord[]> {
  const input = listPainSchema.parse(raw);
  const rows = await listPainRows(db, ctx.userId, {
    from: input.from ? localDayBounds(input.from, ctx.tz).start : undefined,
    to: input.to ? localDayBounds(input.to, ctx.tz).end : undefined,
    includeResolved: input.includeResolved,
    limit: input.limit,
  });
  return rows.map(toRecord);
}

async function recentRows(ctx: Ctx, now: Date) {
  return db.painLog.findMany({
    where: { userId: ctx.userId, deletedAt: null, occurredAt: { gte: new Date(now.getTime() - PAIN_WINDOW_DAYS * 86_400_000), lte: now } },
    orderBy: { occurredAt: "asc" },
  });
}

/** Calm, non-diagnostic warnings from the last 7 days of unresolved entries. */
export async function getPainWarnings(ctx: Ctx, now: Date = new Date()): Promise<PainWarning[]> {
  return evaluatePainWarnings((await recentRows(ctx, now)).map(toEntry), now);
}

/**
 * Shin/calf/foot-arch/ankle/heel/knee entries from the last 7 days (unresolved), for Training's
 * run progression guard.
 */
export async function recentPainForRunGuard(ctx: Ctx, now: Date = new Date()): Promise<PainRecord[]> {
  const rows = await recentRows(ctx, now);
  return filterRunGuardPain(rows, now).map(toRecord);
}
