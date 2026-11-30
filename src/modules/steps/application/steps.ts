import { uuidv7 } from "uuidv7";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { addDays, fromDbDate, toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { averageSteps, daysAtTarget, preferredSteps } from "../domain/steps";
import {
  deleteStepsSchema,
  stepsRangeSchema,
  upsertStepsSchema,
  type DeleteStepsInput,
  type StepsRangeInput,
  type UpsertStepsInput,
} from "../schemas";

export type StepDay = {
  date: string;
  /** Preferred value for the day; null = nothing logged (never 0). */
  steps: number | null;
  source: string | null;
  activeMinutes: number | null;
  walkingMinutes: number | null;
  version: number | null;
};

/** Upserts one source's count for a local date (manual by default). */
export async function upsertSteps(ctx: Ctx, raw: UpsertStepsInput): Promise<StepDay> {
  const input = upsertStepsSchema.parse(raw);
  if (input.localDate > todayIn(ctx.tz)) throw new InvalidInputError("Can't log steps for a future date.");
  const localDate = toDbDate(input.localDate);
  const data = {
    steps: input.steps,
    activeMinutes: input.activeMinutes ?? null,
    walkingMinutes: input.walkingMinutes ?? null,
  };
  const row = await db.$transaction(async (tx) => {
    const existing = await tx.stepLog.findFirst({ where: { userId: ctx.userId, localDate, source: input.source } });
    if (!existing) {
      return tx.stepLog.create({ data: { id: uuidv7(), userId: ctx.userId, localDate, source: input.source, ...data } });
    }
    if (input.baseVersion !== undefined && existing.version !== input.baseVersion) {
      throw new ConflictError("StepLog", existing.id, existing.version);
    }
    const res = await tx.stepLog.updateMany({
      where: { id: existing.id, userId: ctx.userId, version: existing.version },
      data: { ...data, deletedAt: null, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("StepLog", existing.id, existing.version + 1);
    const after = await tx.stepLog.findFirstOrThrow({ where: { id: existing.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: "step_log", entityId: existing.id, action: "update", before: existing, after, actor: "user" });
    return after;
  });
  return { date: input.localDate, steps: row.steps, source: row.source, activeMinutes: row.activeMinutes, walkingMinutes: row.walkingMinutes, version: row.version };
}

export async function deleteSteps(ctx: Ctx, raw: DeleteStepsInput): Promise<{ localDate: string }> {
  const input = deleteStepsSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const existing = await tx.stepLog.findFirst({
      where: { userId: ctx.userId, localDate: toDbDate(input.localDate), source: input.source, deletedAt: null },
    });
    if (!existing) throw new NotFoundError("StepLog");
    await tx.stepLog.updateMany({ where: { id: existing.id, userId: ctx.userId }, data: { deletedAt: new Date(), version: { increment: 1 } } });
    await writeAudit(tx, { userId: ctx.userId, entity: "step_log", entityId: existing.id, action: "delete", before: existing, actor: "user" });
  });
  return { localDate: input.localDate };
}

export type StepsRange = {
  from: string;
  to: string;
  days: StepDay[];
  target: number | null;
  stats: { daysLogged: number; avg: number | null; daysAtTarget: number | null };
};

export async function getStepsRange(ctx: Ctx, raw: StepsRangeInput): Promise<StepsRange> {
  const { from, to } = stepsRangeSchema.parse(raw);
  const span = (toDbDate(to).getTime() - toDbDate(from).getTime()) / 86_400_000;
  if (span < 0 || span > 400) throw new InvalidInputError("Invalid range.");
  const [rows, settings] = await Promise.all([
    db.stepLog.findMany({
      where: { userId: ctx.userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    }),
    db.userSettings.findUnique({ where: { userId: ctx.userId }, select: { stepsTarget: true } }),
  ]);
  const byDate = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = fromDbDate(r.localDate);
    byDate.set(k, [...(byDate.get(k) ?? []), r]);
  }
  const days: StepDay[] = Array.from({ length: span + 1 }, (_, i) => {
    const date = addDays(from, i);
    const dayRows = byDate.get(date) ?? [];
    const best = preferredSteps(dayRows);
    const row = best ? dayRows.find((r) => r.source === best.source) : undefined;
    return {
      date,
      steps: row?.steps ?? null,
      source: row?.source ?? null,
      activeMinutes: row?.activeMinutes ?? null,
      walkingMinutes: row?.walkingMinutes ?? null,
      version: row?.version ?? null,
    };
  });
  const target = settings?.stepsTarget ?? null;
  const { avg, count } = averageSteps(days);
  return { from, to, days, target, stats: { daysLogged: count, avg, daysAtTarget: daysAtTarget(days, target) } };
}
