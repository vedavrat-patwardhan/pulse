import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { ConflictError, InvalidInputError, NotFoundError, mapDbError } from "@/lib/errors";
import { addDays, localDateSchema, toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { classifyVacations, findOverlap, rangeProblem, vacationDateSet } from "../domain/vacation";
import {
  findLive,
  listInRange,
  listLive,
  lockUserVacations,
  toView,
  type VacationView,
} from "../infrastructure/vacation-repository";
import {
  deleteVacationSchema,
  endVacationSchema,
  startVacationSchema,
  updateVacationSchema,
  type DeleteVacationInput,
  type EndVacationInput,
  type StartVacationInput,
  type UpdateVacationInput,
} from "../schemas";

const ENTITY = "vacation";

function assertRange(startDate: string, endDate: string) {
  const problem = rangeProblem(startDate, endDate);
  if (problem) throw new InvalidInputError(problem);
}

const fmt = (d: string) => d;

/** Overlapping vacations are rejected (not merged) so the user always sees exactly what they entered. */
function assertNoOverlap(existing: readonly VacationView[], range: { startDate: string; endDate: string }, excludeId?: string) {
  const clash = findOverlap(existing, range, excludeId);
  if (clash) {
    throw new InvalidInputError(`These dates overlap another vacation (${fmt(clash.startDate)} to ${fmt(clash.endDate)}). Edit that one instead.`);
  }
}

/** Idempotent on `id`: replaying the same start (offline retry) returns the stored row. */
export async function startVacation(ctx: Ctx, rawInput: StartVacationInput): Promise<VacationView> {
  const { id, startDate, endDate, note } = startVacationSchema.parse(rawInput);
  assertRange(startDate, endDate);
  try {
    return await db.$transaction(async (tx) => {
      await lockUserVacations(tx, ctx.userId);
      const replay = await tx.vacation.findFirst({ where: { id, userId: ctx.userId } });
      if (replay && replay.deletedAt === null) return toView(replay);
      if (replay) throw new NotFoundError("Vacation");

      assertNoOverlap(await listLive(tx, ctx.userId), { startDate, endDate });
      const row = await tx.vacation.create({
        data: { id, userId: ctx.userId, startDate: toDbDate(startDate), endDate: toDbDate(endDate), note },
      });
      await writeAudit(tx, { userId: ctx.userId, entity: ENTITY, entityId: id, action: "create", after: row, actor: "user" });
      return toView(row);
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

export async function updateVacation(ctx: Ctx, rawInput: UpdateVacationInput): Promise<VacationView> {
  const { id, baseVersion, patch } = updateVacationSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    await lockUserVacations(tx, ctx.userId);
    const before = await findLive(tx, ctx.userId, id);
    if (!before) throw new NotFoundError("Vacation");
    if (before.version !== baseVersion) throw new ConflictError("Vacation", id, before.version);

    const startDate = patch.startDate ?? before.startDate;
    const endDate = patch.endDate ?? before.endDate;
    assertRange(startDate, endDate);
    assertNoOverlap(await listLive(tx, ctx.userId), { startDate, endDate }, id);

    const res = await tx.vacation.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: {
        startDate: toDbDate(startDate),
        endDate: toDbDate(endDate),
        ...(patch.note !== undefined ? { note: patch.note || null } : {}),
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("Vacation", id, before.version + 1);
    const after = await tx.vacation.findFirstOrThrow({ where: { id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: ENTITY, entityId: id, action: "update", before, after, actor: "user" });
    return toView(after);
  });
}

/**
 * Ends the vacation that covers today (or the one named by `id`, if it covers today). A vacation
 * that started before today now ends yesterday; one that starts today is removed. Null when none.
 */
export async function endVacation(ctx: Ctx, rawInput: EndVacationInput = {}): Promise<VacationView | null> {
  const { id } = endVacationSchema.parse(rawInput);
  const today = todayIn(ctx.tz);
  return db.$transaction(async (tx) => {
    await lockUserVacations(tx, ctx.userId);
    const active = (await listLive(tx, ctx.userId)).find(
      (v) => v.startDate <= today && today <= v.endDate && (!id || v.id === id),
    );
    if (!active) return null;

    if (active.startDate >= today) {
      await tx.vacation.updateMany({
        where: { id: active.id, userId: ctx.userId, deletedAt: null },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
      await writeAudit(tx, { userId: ctx.userId, entity: ENTITY, entityId: active.id, action: "delete", before: active, actor: "user" });
      return { ...active, deletedAt: new Date(), version: active.version + 1 };
    }
    await tx.vacation.updateMany({
      where: { id: active.id, userId: ctx.userId, deletedAt: null },
      data: { endDate: toDbDate(addDays(today, -1)), version: { increment: 1 } },
    });
    const after = await tx.vacation.findFirstOrThrow({ where: { id: active.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: ENTITY, entityId: active.id, action: "update", before: active, after, actor: "user" });
    return toView(after);
  });
}

export async function deleteVacation(ctx: Ctx, rawInput: DeleteVacationInput) {
  const { id, baseVersion } = deleteVacationSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await findLive(tx, ctx.userId, id);
    if (!before) throw new NotFoundError("Vacation");
    if (before.version !== baseVersion) throw new ConflictError("Vacation", id, before.version);
    const res = await tx.vacation.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("Vacation", id, before.version + 1);
    await writeAudit(tx, { userId: ctx.userId, entity: ENTITY, entityId: id, action: "delete", before, actor: "user" });
    return { id };
  });
}

export async function listVacations(ctx: Ctx) {
  const all = await listLive(db, ctx.userId);
  return classifyVacations(all, todayIn(ctx.tz));
}

export async function getVacationOn(ctx: Ctx, localDate: string): Promise<VacationView | null> {
  const date = localDateSchema.parse(localDate);
  const [row] = await listInRange(db, ctx.userId, date, date);
  return row ?? null;
}

/** Vacation dates within [from, to] for one user. System helper: no ctx, safe on the cron path. */
export async function vacationDatesInRange(
  userId: string,
  from: string,
  to: string,
  client: Prisma.TransactionClient | typeof db = db,
): Promise<Set<string>> {
  return vacationDateSet(await listInRange(client, userId, from, to), from, to);
}

/** Batch variant for the reminder tick: user id -> vacation dates within [from, to]. */
export async function vacationDatesForUsers(userIds: string[], from: string, to: string): Promise<Map<string, Set<string>>> {
  const rows = await db.vacation.findMany({
    where: { userId: { in: userIds }, deletedAt: null, startDate: { lte: toDbDate(to) }, endDate: { gte: toDbDate(from) } },
  });
  const byUser = new Map<string, VacationView[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), toView(r)]);
  return new Map([...byUser].map(([uid, vs]) => [uid, vacationDateSet(vs, from, to)]));
}
