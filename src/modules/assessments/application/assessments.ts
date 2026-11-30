import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { fromDbDate, toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { addMeasurement, addMetric } from "@/modules/metrics";
import { compareResults, type TestComparison } from "../domain/compare";
import { buildCheckpoints, checkpointStatus, type CheckpointStatus } from "../domain/schedule";
import {
  conditionsSchema,
  deleteAssessmentSchema,
  recordAssessmentSchema,
  updateAssessmentSchema,
  type Conditions,
  type DeleteAssessmentInput,
  type RecordAssessmentInput,
  type UpdateAssessmentInput,
} from "../schemas";
import { derivedId } from "./ids";

export type LinkedReading = { kind: "metric" | "measurement"; id: string; type: string };

export type AssessmentView = {
  id: string;
  scheduleId: string | null;
  /** Plan week of its checkpoint (0 = baseline); null for a standalone assessment. */
  weekNumber: number | null;
  performedAt: string;
  localDate: string;
  conditions: Conditions;
  /** Body readings written alongside this assessment (see the metrics module). */
  linked: LinkedReading[];
  version: number;
  results: Array<{ test: string; value: number; unit: string; notes: string | null }>;
};

type Row = Prisma.FitnessAssessmentGetPayload<{ include: { results: true; schedule: { select: { weekNumber: true } } } }>;
const INCLUDE = { results: true, schedule: { select: { weekNumber: true } } } as const;
const TX_OPTS = { timeout: 20_000, maxWait: 10_000 } as const;

function toView(row: Row): AssessmentView {
  const raw = (row.conditions ?? {}) as Record<string, unknown>;
  const { linked, ...rest } = raw;
  const parsed = conditionsSchema.safeParse(rest);
  return {
    id: row.id,
    scheduleId: row.scheduleId,
    weekNumber: row.schedule?.weekNumber ?? null,
    performedAt: row.performedAt.toISOString(),
    localDate: fromDbDate(row.localDate),
    conditions: parsed.success ? parsed.data : { timeOfDay: "morning" },
    linked: Array.isArray(linked) ? (linked as LinkedReading[]) : [],
    version: row.version,
    results: [...row.results]
      .sort((a, b) => a.test.localeCompare(b.test))
      .map((r) => ({ test: r.test, value: r.value, unit: r.unit, notes: r.notes })),
  };
}

function assertNotFuture(at: Date) {
  if (at.getTime() > Date.now() + 5 * 60_000) throw new InvalidInputError("That time is in the future.");
}

// ---- schedule

export type ScheduleItem = {
  id: string;
  weekNumber: number;
  dueDate: string;
  status: CheckpointStatus;
  /** The assessment recorded against this checkpoint (latest), if any. */
  assessmentId: string | null;
  performedOn: string | null;
};

export type AssessmentSchedule = { planName: string | null; planId: string | null; items: ScheduleItem[] };

/**
 * Makes sure the checkpoints exist: weeks 0 (baseline at the plan's start date), 4, 8, 12 and 16 of the active
 * training plan, due = startDate + 7 x week days (only weeks within the plan's length). Idempotent. Without an
 * active plan, a single standalone baseline checkpoint (due today, the first time) is kept instead.
 */
export async function ensureAssessmentSchedule(ctx: Ctx): Promise<{ id: string; weekNumber: number; dueDate: string; planId: string | null; planName: string | null }[]> {
  return db.$transaction(async (tx) => {
    // Two concurrent callers must not both create the standalone baseline (NULL plan ids are distinct in a unique index).
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`assessment-schedule:${ctx.userId}`}))`;
    const plan = await tx.trainingPlan.findFirst({
      where: { userId: ctx.userId, status: "active", deletedAt: null },
      orderBy: { startDate: "desc" },
    });

    if (plan) {
      const existing = await tx.assessmentSchedule.findMany({ where: { userId: ctx.userId, planId: plan.id } });
      const have = new Set(existing.map((e) => e.weekNumber));
      const missing = buildCheckpoints(fromDbDate(plan.startDate), plan.weeks).filter((c) => !have.has(c.weekNumber));
      if (missing.length > 0) {
        await tx.assessmentSchedule.createMany({
          data: missing.map((c) => ({ id: uuidv7(), userId: ctx.userId, planId: plan.id, weekNumber: c.weekNumber, dueDate: toDbDate(c.dueDate) })),
          skipDuplicates: true,
        });
      }
      const rows = await tx.assessmentSchedule.findMany({ where: { userId: ctx.userId, planId: plan.id }, orderBy: { weekNumber: "asc" } });
      return rows.map((r) => ({ id: r.id, weekNumber: r.weekNumber, dueDate: fromDbDate(r.dueDate), planId: plan.id, planName: plan.name }));
    }

    let baseline = await tx.assessmentSchedule.findFirst({ where: { userId: ctx.userId, planId: null, weekNumber: 0 } });
    baseline ??= await tx.assessmentSchedule.create({
      data: { id: uuidv7(), userId: ctx.userId, planId: null, weekNumber: 0, dueDate: toDbDate(todayIn(ctx.tz)) },
    });
    return [{ id: baseline.id, weekNumber: 0, dueDate: fromDbDate(baseline.dueDate), planId: null, planName: null }];
  }, TX_OPTS);
}

/** The checkpoints with their status today: done, due, overdue or upcoming. */
export async function getAssessmentSchedule(ctx: Ctx): Promise<AssessmentSchedule> {
  const rows = await ensureAssessmentSchedule(ctx);
  const done = await db.fitnessAssessment.findMany({
    where: { userId: ctx.userId, deletedAt: null, scheduleId: { in: rows.map((r) => r.id) } },
    select: { id: true, scheduleId: true, localDate: true, performedAt: true },
    orderBy: { performedAt: "desc" },
  });
  const latest = new Map<string, (typeof done)[number]>();
  for (const d of done) if (d.scheduleId && !latest.has(d.scheduleId)) latest.set(d.scheduleId, d);
  const today = todayIn(ctx.tz);
  return {
    planId: rows[0]?.planId ?? null,
    planName: rows[0]?.planName ?? null,
    items: rows.map((r) => {
      const a = latest.get(r.id);
      return {
        id: r.id,
        weekNumber: r.weekNumber,
        dueDate: r.dueDate,
        status: checkpointStatus(r.dueDate, !!a, today),
        assessmentId: a?.id ?? null,
        performedOn: a ? fromDbDate(a.localDate) : null,
      };
    }),
  };
}

// ---- record / edit / delete

/**
 * Records an assessment with its results. Idempotent by `id`: a retry returns the stored one. Optional body readings
 * (weight, body fat, waist) are written through the metrics module under ids derived from the assessment id (so a
 * retry doesn't duplicate them) and linked from `conditions.linked`.
 */
export async function recordAssessment(ctx: Ctx, raw: RecordAssessmentInput): Promise<AssessmentView> {
  const input = recordAssessmentSchema.parse(raw);
  assertNotFuture(input.performedAt);

  const existing = await db.fitnessAssessment.findFirst({ where: { id: input.id, userId: ctx.userId }, include: INCLUDE });
  if (existing) {
    if (existing.deletedAt) throw new InvalidInputError("This assessment was deleted.");
    return toView(existing);
  }
  if (input.scheduleId) {
    const schedule = await db.assessmentSchedule.findFirst({ where: { id: input.scheduleId, userId: ctx.userId }, select: { id: true } });
    if (!schedule) throw new NotFoundError("AssessmentSchedule");
  }

  const linked: LinkedReading[] = [];
  const common = { measuredAt: input.performedAt, source: "assessment", notes: `Assessment ${input.id}` };
  const body = input.body;
  if (body?.weightKg !== undefined) {
    const id = derivedId(input.id, "weight");
    await addMetric(ctx, { id, type: "weight", value: body.weightKg, unit: "kg", ...common });
    linked.push({ kind: "metric", id, type: "weight" });
  }
  if (body?.bodyFatPct !== undefined) {
    const id = derivedId(input.id, "body_fat_pct");
    await addMetric(ctx, { id, type: "body_fat_pct", value: body.bodyFatPct, unit: "%", ...common });
    linked.push({ kind: "metric", id, type: "body_fat_pct" });
  }
  if (body?.waist) {
    const id = derivedId(input.id, "waist_navel");
    await addMeasurement(ctx, { id, site: "waist_navel", value: body.waist.value, unit: body.waist.unit, ...common });
    linked.push({ kind: "measurement", id, type: "waist_navel" });
  }

  const row = await db.$transaction(async (tx) => {
    const again = await tx.fitnessAssessment.findFirst({ where: { id: input.id, userId: ctx.userId }, select: { id: true } });
    if (again) return tx.fitnessAssessment.findFirstOrThrow({ where: { id: input.id, userId: ctx.userId }, include: INCLUDE });
    return tx.fitnessAssessment.create({
      data: {
        id: input.id,
        userId: ctx.userId,
        scheduleId: input.scheduleId ?? null,
        performedAt: input.performedAt,
        localDate: toDbDate(todayIn(ctx.tz, input.performedAt)),
        conditions: { ...input.conditions, linked } as Prisma.InputJsonValue,
        results: {
          create: input.results.map((r) => ({
            id: uuidv7(),
            userId: ctx.userId,
            test: r.test,
            value: r.value,
            unit: r.unit,
            notes: r.notes || null,
          })),
        },
      },
      include: INCLUDE,
    });
  }, TX_OPTS);
  return toView(row);
}

/** Replaces the conditions, time and/or the whole set of results. Audited; version-checked when `baseVersion` is given. */
export async function updateAssessment(ctx: Ctx, raw: UpdateAssessmentInput): Promise<AssessmentView> {
  const input = updateAssessmentSchema.parse(raw);
  if (input.performedAt) assertNotFuture(input.performedAt);
  const row = await db.$transaction(async (tx) => {
    const before = await tx.fitnessAssessment.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null }, include: INCLUDE });
    if (!before) throw new NotFoundError("FitnessAssessment");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("FitnessAssessment", before.id, before.version);
    }
    const prevConditions = (before.conditions ?? {}) as Record<string, unknown>;
    const res = await tx.fitnessAssessment.updateMany({
      where: { id: before.id, userId: ctx.userId, version: before.version },
      data: {
        ...(input.performedAt ? { performedAt: input.performedAt, localDate: toDbDate(todayIn(ctx.tz, input.performedAt)) } : {}),
        ...(input.conditions ? { conditions: { ...input.conditions, linked: prevConditions.linked ?? [] } as Prisma.InputJsonValue } : {}),
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("FitnessAssessment", before.id, before.version + 1);
    if (input.results) {
      await tx.assessmentResult.deleteMany({ where: { assessmentId: before.id, userId: ctx.userId } });
      await tx.assessmentResult.createMany({
        data: input.results.map((r) => ({
          id: uuidv7(),
          userId: ctx.userId,
          assessmentId: before.id,
          test: r.test,
          value: r.value,
          unit: r.unit,
          notes: r.notes || null,
        })),
      });
    }
    const after = await tx.fitnessAssessment.findFirstOrThrow({ where: { id: before.id, userId: ctx.userId }, include: INCLUDE });
    await writeAudit(tx, { userId: ctx.userId, entity: "fitness_assessment", entityId: before.id, action: "update", before, after, actor: "user" });
    return after;
  }, TX_OPTS);
  return toView(row);
}

/** Soft delete (audited). Linked body readings stay: they are valid readings in their own right. */
export async function deleteAssessment(ctx: Ctx, raw: DeleteAssessmentInput): Promise<{ id: string }> {
  const input = deleteAssessmentSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const before = await tx.fitnessAssessment.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null }, include: INCLUDE });
    if (!before) throw new NotFoundError("FitnessAssessment");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("FitnessAssessment", before.id, before.version);
    }
    await tx.fitnessAssessment.updateMany({
      where: { id: before.id, userId: ctx.userId },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, { userId: ctx.userId, entity: "fitness_assessment", entityId: before.id, action: "delete", before, actor: "user" });
  }, TX_OPTS);
  return { id: input.id };
}

// ---- reads

/** Every live assessment, newest first. */
export async function listAssessments(ctx: Ctx): Promise<AssessmentView[]> {
  const rows = await db.fitnessAssessment.findMany({
    where: { userId: ctx.userId, deletedAt: null },
    include: INCLUDE,
    orderBy: { performedAt: "desc" },
  });
  return rows.map(toView);
}

export type AssessmentComparison = { assessments: number; tests: TestComparison[] };

/** Per test: baseline (first result), latest, change, and the series across checkpoints. */
export async function compareAssessments(ctx: Ctx): Promise<AssessmentComparison> {
  const list = await listAssessments(ctx);
  return {
    assessments: list.length,
    tests: compareResults(list.map((a) => ({ id: a.id, date: a.localDate, weekNumber: a.weekNumber, results: a.results }))),
  };
}
