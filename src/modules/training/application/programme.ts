import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { addDays, fromDbDate, toDbDate, weekdayOf } from "@/lib/local-date";
import { formatMinute, todayIn } from "@/lib/time";
import { buildProgramme, weekNumberOn } from "../domain/programme";
import { readFlow } from "../domain/flow";
import { recentPainForRunGuard } from "@/modules/recovery/application/pain";
import { describeRunPrescription, runProgressionGuard, type RunPrescription } from "../domain/run";
import type { ProgressionRule } from "../domain/strength";
import {
  addTemplateExerciseSchema,
  createDefaultProgrammeSchema,
  programmeWeekSchema,
  removeTemplateExerciseSchema,
  reorderTemplateExercisesSchema,
  scheduledSessionSchema,
  templateIdSchema,
  updateTemplateExerciseSchema,
  type AddTemplateExerciseInput,
  type CreateDefaultProgrammeInput,
  type ProgrammeWeekInput,
  type RemoveTemplateExerciseInput,
  type ReorderTemplateExercisesInput,
  type UpdateTemplateExerciseInput,
} from "../schemas";

type Client = Prisma.TransactionClient;
type Json = Record<string, unknown>;

const json = (v: unknown) => v as Prisma.InputJsonValue;

export type PlanView = {
  id: string;
  name: string;
  startDate: string;
  weeks: number;
  status: string;
  version: number;
  notes: string | null;
  phases: { id: string; name: string; weekFrom: number; weekTo: number; focus: string | null }[];
  weekRows: { weekNumber: number; isDeload: boolean; notes: string | null; phaseId: string | null }[];
  /** Today's programme week (1-based), or null before the start or after the last week. */
  currentWeek: number | null;
  state: "upcoming" | "active" | "finished";
};

export type TemplateExerciseView = {
  rowId: string;
  exerciseId: string;
  name: string;
  kind: string;
  loadType: string;
  order: number;
  targetSets: number;
  targetRepsMin: number | null;
  targetRepsMax: number | null;
  targetDurationSec: number | null;
  targetRpe: number | null;
  restSec: number;
  rule: ProgressionRule | null;
  notes: string | null;
};

export type TemplateView = {
  id: string;
  name: string;
  kind: string;
  targetDurationMin: number | null;
  notes: string | null;
  version: number;
  prescription: Json | null;
  exercises: TemplateExerciseView[];
};

function toPlanView(
  plan: { id: string; name: string; startDate: Date; weeks: number; status: string; version: number; notes: string | null },
  phases: PlanView["phases"],
  weekRows: PlanView["weekRows"],
  tz: string,
): PlanView {
  const startDate = fromDbDate(plan.startDate);
  const today = todayIn(tz);
  const currentWeek = weekNumberOn(startDate, today, plan.weeks);
  const state = today < startDate ? "upcoming" : currentWeek == null ? "finished" : "active";
  return { ...plan, startDate, phases, weekRows, currentWeek, state };
}

async function loadPlanView(client: Client, ctx: Ctx, where: Prisma.TrainingPlanWhereInput): Promise<PlanView | null> {
  const plan = await client.trainingPlan.findFirst({
    where: { userId: ctx.userId, deletedAt: null, ...where },
    orderBy: { createdAt: "desc" },
    include: {
      phases: { orderBy: { sortOrder: "asc" } },
      weekRows: { orderBy: { weekNumber: "asc" } },
    },
  });
  if (!plan) return null;
  return toPlanView(
    plan,
    plan.phases.map((p) => ({ id: p.id, name: p.name, weekFrom: p.weekFrom, weekTo: p.weekTo, focus: p.focus })),
    plan.weekRows.map((w) => ({ weekNumber: w.weekNumber, isDeload: w.isDeload, notes: w.notes, phaseId: w.phaseId })),
    ctx.tz,
  );
}

export const getActivePlan = (ctx: Ctx) => loadPlanView(db, ctx, { status: "active" });
export const listPausedProgrammes = (ctx: Ctx) => db.trainingPlan.findMany({
  where: { userId: ctx.userId, status: "paused", deletedAt: null },
  orderBy: { updatedAt: "desc" }, take: 20,
  select: { id: true, name: true, weeks: true },
});

export async function setProgrammePaused(ctx: Ctx, raw: unknown) {
  const { id, paused } = z.object({ id: z.uuid(), paused: z.boolean() }).parse(raw);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.userId}:training_plan`}))`;
    const where = { id, userId: ctx.userId, deletedAt: null };
    const plan = await tx.trainingPlan.findFirst({ where, select: { name: true, status: true } });
    if (!plan) throw new NotFoundError("Training programme");
    if (plan.status === (paused ? "paused" : "active")) return { name: plan.name, paused };
    if (plan.status !== (paused ? "active" : "paused")) throw new InvalidInputError("This programme is no longer available for that change.");
    if (!paused && await tx.trainingPlan.findFirst({ where: { userId: ctx.userId, status: "active", deletedAt: null }, select: { id: true } })) {
      throw new InvalidInputError("Pause your current programme before resuming this one.");
    }
    await tx.trainingPlan.updateMany({ where, data: { status: paused ? "paused" : "active", version: { increment: 1 } } });
    return { name: plan.name, paused };
  });
}

function parseRule(value: unknown): ProgressionRule | null {
  const v = value as Partial<ProgressionRule> | null;
  if (!v || v.type !== "double_progression" || typeof v.incrementKg !== "number") return null;
  return { type: "double_progression", incrementKg: v.incrementKg, maxRpe: v.maxRpe ?? 8, ...(v.maxWeightKg ? { maxWeightKg: v.maxWeightKg } : {}) };
}

export async function loadTemplateView(client: Client, userId: string, id: string): Promise<TemplateView | null> {
  const t = await client.sessionTemplate.findFirst({
    where: { id, userId, deletedAt: null },
    include: { exercises: { orderBy: { order: "asc" }, include: { exercise: { select: { name: true, kind: true, loadType: true } } } } },
  });
  if (!t) return null;
  return {
    id: t.id,
    name: t.name,
    kind: t.kind,
    targetDurationMin: t.targetDurationMin,
    notes: t.notes,
    version: t.version,
    prescription: (t.prescription as Json | null) ?? null,
    exercises: t.exercises.map((e) => ({
      rowId: e.id,
      exerciseId: e.exerciseId,
      name: e.exercise.name,
      kind: e.exercise.kind,
      loadType: e.exercise.loadType,
      order: e.order,
      targetSets: e.targetSets,
      targetRepsMin: e.targetRepsMin,
      targetRepsMax: e.targetRepsMax,
      targetDurationSec: e.targetDurationSec,
      targetRpe: e.targetRpe,
      restSec: e.restSec,
      rule: parseRule(e.progressionRule),
      notes: e.notes,
    })),
  };
}

export async function getSessionTemplate(ctx: Ctx, rawId: string): Promise<TemplateView> {
  const { id } = templateIdSchema.parse({ id: rawId });
  const view = await loadTemplateView(db, ctx.userId, id);
  if (!view) throw new NotFoundError("SessionTemplate");
  return view;
}

/**
 * Creates the 16-week programme (phases, weeks, templates, per-week schedule). Idempotent: when
 * an active plan exists it is returned unchanged.
 */
export async function createDefaultProgramme(
  ctx: Ctx,
  rawInput: CreateDefaultProgrammeInput,
): Promise<{ plan: PlanView; created: boolean }> {
  const { startDate } = createDefaultProgrammeSchema.parse(rawInput);
  const spec = buildProgramme();

  const created = await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.userId}:training_plan`}))`;
      const existing = await tx.trainingPlan.findFirst({ where: { userId: ctx.userId, status: "active", deletedAt: null }, select: { id: true, startDate: true, weeks: true } });
      if (existing) {
        const end = addDays(fromDbDate(existing.startDate), existing.weeks * 7);
        if (todayIn(ctx.tz) < end) return false;
        await tx.trainingPlan.update({ where: { id: existing.id }, data: { status: "completed", version: { increment: 1 } } });
      }

      const slugs = [...new Set([...spec.templates.flatMap((t) => [...t.exercises.map((e) => e.slug), ...t.steps.map((s) => s.slug)])])];
      const lib = await tx.exercise.findMany({ where: { slug: { in: slugs }, userId: null, deletedAt: null }, select: { id: true, slug: true } });
      const bySlug = new Map(lib.map((e) => [e.slug as string, e.id]));
      const missing = slugs.filter((s) => !bySlug.has(s));
      if (missing.length) throw new InvalidInputError(`The exercise library isn't seeded (missing: ${missing.slice(0, 3).join(", ")}). Run pnpm db:seed.`);

      const userId = ctx.userId;
      const planId = uuidv7();
      await tx.trainingPlan.create({
        data: { id: planId, userId, name: spec.name, startDate: toDbDate(startDate), weeks: spec.weeks, status: "active", notes: "Default programme: three full-body sessions, two run-walk sessions, one yoga and recovery day." },
      });
      const phaseIds = spec.phases.map(() => uuidv7());
      await tx.trainingPhase.createMany({
        data: spec.phases.map((p, i) => ({ id: phaseIds[i], userId, planId, name: p.name, weekFrom: p.weekFrom, weekTo: p.weekTo, focus: p.focus, sortOrder: i })),
      });
      const weekIds = new Map(spec.weekPlan.map((w) => [w.weekNumber, uuidv7()]));
      await tx.trainingWeek.createMany({
        data: spec.weekPlan.map((w) => ({
          id: weekIds.get(w.weekNumber) as string,
          userId,
          planId,
          phaseId: phaseIds[w.phaseIndex] ?? null,
          weekNumber: w.weekNumber,
          isDeload: w.isDeload,
          notes: w.notes,
        })),
      });

      const templateIds = new Map(spec.templates.map((t) => [t.key, uuidv7()]));
      const week1Run = spec.weekPlan[0]?.sessions.find((s) => s.templateKey === "run")?.prescription;
      await tx.sessionTemplate.createMany({
        data: spec.templates.map((t) => {
          let prescription: Prisma.InputJsonValue | undefined;
          if (t.steps.length) {
            prescription = json({
              steps: t.steps.map((s) => ({
                exerciseId: bySlug.get(s.slug),
                slug: s.slug,
                durationSec: s.durationSec,
                ...(s.notes ? { notes: s.notes } : {}),
                ...(s.pacing ? { pacing: s.pacing } : {}),
              })),
            });
          } else if (t.key === "run" && week1Run) prescription = json(week1Run);
          return {
            id: templateIds.get(t.key) as string,
            userId,
            planId,
            name: t.name,
            kind: t.kind,
            targetDurationMin: t.targetDurationMin,
            notes: t.notes,
            ...(prescription ? { prescription } : {}),
          };
        }),
      });
      await tx.sessionTemplateExercise.createMany({
        data: spec.templates.flatMap((t) =>
          t.exercises.map((e, order) => ({
            id: uuidv7(),
            userId,
            sessionTemplateId: templateIds.get(t.key) as string,
            exerciseId: bySlug.get(e.slug) as string,
            order,
            targetSets: e.sets,
            targetRepsMin: e.repsMin,
            targetRepsMax: e.repsMax,
            targetDurationSec: e.durationSec ?? null,
            targetRpe: e.rpe,
            restSec: e.restSec,
            progressionRule: json({ type: "double_progression", incrementKg: e.incrementKg ?? 2.5, maxRpe: 8, ...(e.maxWeightKg ? { maxWeightKg: e.maxWeightKg } : {}) }),
            notes: e.notes ?? null,
          })),
        ),
      });
      await tx.trainingWeekSession.createMany({
        data: spec.weekPlan.flatMap((w) =>
          w.sessions.map((s) => ({
            id: uuidv7(),
            userId,
            weekId: weekIds.get(w.weekNumber) as string,
            dayOfWeek: (weekdayOf(startDate) + (s.dayOfWeek + 6) % 7) % 7,
            sessionTemplateId: templateIds.get(s.templateKey) as string,
            ...(s.prescription ? { prescription: json(s.prescription) } : {}),
          })),
        ),
      });
      return true;
    },
    { timeout: 20_000, maxWait: 10_000 },
  );

  const plan = await getActivePlan(ctx);
  if (!plan) throw new NotFoundError("TrainingPlan");
  return { plan, created };
}

// ── Week + scheduled session ────────────────────────────────────────────────

export type WeekDayView = {
  dayOfWeek: number;
  localDate: string;
  template: { id: string; name: string; kind: string; targetDurationMin: number | null; exerciseCount: number; isFlow: boolean } | null;
  prescription: Json | null;
  /** One-line description of the day's run prescription, if any. */
  summary: string | null;
  isDeload: boolean;
  session: { id: string; status: string } | null;
};

export type ProgrammeWeekView = {
  planId: string;
  weekNumber: number;
  isDeload: boolean;
  notes: string | null;
  phase: { name: string; focus: string | null } | null;
  days: WeekDayView[];
};

function runSummary(prescription: Json | null, kind: string): string | null {
  const flow = readFlow(prescription);
  if (flow) return [typeof prescription?.startMinute === "number" ? formatMinute(prescription.startMinute) : null, `${flow.steps.length} ${flow.steps.length === 1 ? "step" : "steps"}`].filter(Boolean).join(" · ");
  if (kind !== "run" || !prescription || !Array.isArray(prescription.blocks)) return null;
  return describeRunPrescription(prescription as unknown as RunPrescription) || null;
}

export async function getProgrammeWeek(ctx: Ctx, rawInput: ProgrammeWeekInput | number): Promise<ProgrammeWeekView> {
  const { weekNumber } = programmeWeekSchema.parse(typeof rawInput === "number" ? { weekNumber: rawInput } : rawInput);
  const plan = await db.trainingPlan.findFirst({ where: { userId: ctx.userId, status: "active", deletedAt: null } });
  if (!plan || weekNumber > plan.weeks) throw new NotFoundError("TrainingWeek");
  const week = await db.trainingWeek.findFirst({
    where: { planId: plan.id, userId: ctx.userId, weekNumber },
    include: {
      phase: { select: { name: true, focus: true } },
      sessions: { include: { sessionTemplate: { include: { _count: { select: { exercises: true } } } } } },
    },
  });
  if (!week) throw new NotFoundError("TrainingWeek");

  const start = fromDbDate(plan.startDate);
  const weekStart = addDays(start, (weekNumber - 1) * 7);
  const weekEnd = addDays(weekStart, 6);
  const sessions = await db.trainingSession.findMany({
    where: { userId: ctx.userId, planId: plan.id, deletedAt: null, localDate: { gte: toDbDate(weekStart), lte: toDbDate(weekEnd) } },
    orderBy: { startedAt: "desc" },
    select: { id: true, status: true, localDate: true, sessionTemplateId: true },
  });

  const days = Array.from({ length: 7 }, (_, idx): WeekDayView => {
    const localDate = addDays(weekStart, idx);
    const dow = weekdayOf(localDate);
    const ws = week.sessions.find((s) => s.dayOfWeek === dow);
    const t = ws?.sessionTemplate;
    const prescription = ((ws?.prescription ?? t?.prescription) as Json | null) ?? null;
    const done =
      sessions.find((s) => fromDbDate(s.localDate) === localDate && s.sessionTemplateId === t?.id && s.status !== "abandoned") ?? null;
    return {
      dayOfWeek: dow,
      localDate,
      template: t && !t.deletedAt ? { id: t.id, name: t.name, kind: t.kind, targetDurationMin: t.targetDurationMin, exerciseCount: readFlow(prescription)?.steps.length ?? t._count.exercises, isFlow: readFlow(prescription) !== null } : null,
      prescription,
      summary: t ? runSummary(prescription, t.kind) : null,
      isDeload: week.isDeload,
      session: done ? { id: done.id, status: done.status } : null,
    };
  });
  return { planId: plan.id, weekNumber, isDeload: week.isDeload, notes: week.notes, phase: week.phase, days };
}

export type ScheduledSession = {
  planId: string;
  weekNumber: number;
  isDeload: boolean;
  template: TemplateView;
  prescription: Json | null;
  summary: string | null;
  /** The session already started or finished for this date from this template, if any. */
  session: { id: string; status: string } | null;
  /** Run templates only: set when recent shin/calf/foot pain means this week's run volume should be held. */
  runGuard: { holdVolume: true; message: string } | null;
};

export async function getPlanForDate(ctx: Ctx, localDate: string) {
  const plan = await db.trainingPlan.findFirst({ where: { userId: ctx.userId, status: "active", deletedAt: null } });
  if (!plan || fromDbDate(plan.startDate) <= localDate) return plan;
  // A future replacement starts on its selected date. Earlier days can still use the previous programme.
  return db.trainingPlan.findFirst({
    where: { userId: ctx.userId, status: "archived", deletedAt: null, startDate: { lte: toDbDate(localDate) } },
    orderBy: [{ createdAt: "desc" }],
  });
}

/** The programme's session for a date: template plus that week's prescription, or null. */
export async function getScheduledSession(
  ctx: Ctx,
  rawInput: { localDate: string } | string,
  options?: { plan?: ReturnType<typeof getPlanForDate>; includeRunGuard?: boolean },
): Promise<ScheduledSession | null> {
  const { localDate } = scheduledSessionSchema.parse(typeof rawInput === "string" ? { localDate: rawInput } : rawInput);
  const plan = await (options?.plan ?? getPlanForDate(ctx, localDate));
  if (!plan) return null;
  const weekNumber = weekNumberOn(fromDbDate(plan.startDate), localDate, plan.weeks);
  if (weekNumber == null) return null;
  const week = await db.trainingWeek.findFirst({
    where: { planId: plan.id, userId: ctx.userId, weekNumber },
    include: { sessions: { where: { dayOfWeek: weekdayOf(localDate) } } },
  });
  const ws = week?.sessions[0];
  if (!week || !ws) return null;
  const [template, existing] = await Promise.all([
    loadTemplateView(db, ctx.userId, ws.sessionTemplateId),
    db.trainingSession.findFirst({
      where: { userId: ctx.userId, localDate: toDbDate(localDate), sessionTemplateId: ws.sessionTemplateId, deletedAt: null, status: { not: "abandoned" } },
      orderBy: { startedAt: "desc" },
      select: { id: true, status: true },
    }),
  ]);
  if (!template) return null;
  const prescription = (ws.prescription as Json | null) ?? null;
  let runGuard: ScheduledSession["runGuard"] = null;
  if (template.kind === "run" && options?.includeRunGuard !== false) {
    // A pain-read failure must not hide the session: the guard is advice, not a gate.
    const pain = await recentPainForRunGuard(ctx).catch(() => []);
    const guard = runProgressionGuard({
      lastWeeksRunSec: [],
      proposedSec: 1,
      recentPain: pain.map((p) => ({ area: p.bodyArea, intensity: p.intensity })),
    });
    if (guard.reason === "pain") runGuard = { holdVolume: true, message: guard.message };
  }
  return { planId: plan.id, weekNumber, isDeload: week.isDeload, template, prescription, summary: runSummary(prescription ?? template.prescription, template.kind), session: existing, runGuard };
}

// ── Template editing ────────────────────────────────────────────────────────

async function bumpTemplate(tx: Client, userId: string, templateId: string, baseVersion: number) {
  const t = await tx.sessionTemplate.findFirst({ where: { id: templateId, userId, deletedAt: null } });
  if (!t) throw new NotFoundError("SessionTemplate");
  if (t.version !== baseVersion) throw new ConflictError("SessionTemplate", templateId, t.version);
  const res = await tx.sessionTemplate.updateMany({ where: { id: templateId, userId, version: baseVersion }, data: { version: { increment: 1 } } });
  if (res.count === 0) throw new ConflictError("SessionTemplate", templateId, baseVersion + 1);
  return t;
}

async function auditTemplate(tx: Client, userId: string, templateId: string, before: TemplateView | null) {
  const after = await loadTemplateView(tx, userId, templateId);
  await writeAudit(tx, { userId, entity: "session_template", entityId: templateId, action: "update", before, after, actor: "user" });
  if (!after) throw new NotFoundError("SessionTemplate");
  return after;
}

export async function updateSessionTemplateExercise(ctx: Ctx, rawInput: UpdateTemplateExerciseInput): Promise<TemplateView> {
  const { templateId, baseVersion, rowId, patch } = updateTemplateExerciseSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadTemplateView(tx, ctx.userId, templateId);
    await bumpTemplate(tx, ctx.userId, templateId, baseVersion);
    const row = before?.exercises.find((e) => e.rowId === rowId);
    if (!row) throw new NotFoundError("SessionTemplateExercise");
    const min = patch.targetRepsMin !== undefined ? patch.targetRepsMin : row.targetRepsMin;
    const max = patch.targetRepsMax !== undefined ? patch.targetRepsMax : row.targetRepsMax;
    if (min != null && max != null && max < min) throw new InvalidInputError("Max reps can't be below min reps.");
    await tx.sessionTemplateExercise.updateMany({ where: { id: rowId, userId: ctx.userId, sessionTemplateId: templateId }, data: patch });
    return auditTemplate(tx, ctx.userId, templateId, before);
  });
}

export async function addSessionTemplateExercise(ctx: Ctx, rawInput: AddTemplateExerciseInput): Promise<TemplateView> {
  const input = addTemplateExerciseSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadTemplateView(tx, ctx.userId, input.templateId);
    await bumpTemplate(tx, ctx.userId, input.templateId, input.baseVersion);
    const ex = await tx.exercise.findFirst({ where: { id: input.exerciseId, deletedAt: null, OR: [{ userId: null }, { userId: ctx.userId }] } });
    if (!ex) throw new InvalidInputError("That exercise isn't available.");
    const last = await tx.sessionTemplateExercise.aggregate({ where: { userId: ctx.userId, sessionTemplateId: input.templateId }, _max: { order: true } });
    await tx.sessionTemplateExercise.create({
      data: {
        id: uuidv7(),
        userId: ctx.userId,
        sessionTemplateId: input.templateId,
        exerciseId: input.exerciseId,
        order: (last._max.order ?? -1) + 1,
        targetSets: input.targetSets,
        targetRepsMin: input.targetRepsMin,
        targetRepsMax: input.targetRepsMax,
        targetDurationSec: input.targetDurationSec,
        targetRpe: input.targetRpe,
        restSec: input.restSec,
        notes: input.notes,
        ...(ex.loadType === "weight" ? { progressionRule: json({ type: "double_progression", incrementKg: 2.5, maxRpe: 8 }) } : {}),
      },
    });
    return auditTemplate(tx, ctx.userId, input.templateId, before);
  });
}

export async function removeSessionTemplateExercise(ctx: Ctx, rawInput: RemoveTemplateExerciseInput): Promise<TemplateView> {
  const input = removeTemplateExerciseSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadTemplateView(tx, ctx.userId, input.templateId);
    await bumpTemplate(tx, ctx.userId, input.templateId, input.baseVersion);
    const res = await tx.sessionTemplateExercise.deleteMany({ where: { id: input.rowId, userId: ctx.userId, sessionTemplateId: input.templateId } });
    if (res.count === 0) throw new NotFoundError("SessionTemplateExercise");
    return auditTemplate(tx, ctx.userId, input.templateId, before);
  });
}

export async function reorderSessionTemplateExercises(ctx: Ctx, rawInput: ReorderTemplateExercisesInput): Promise<TemplateView> {
  const input = reorderTemplateExercisesSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadTemplateView(tx, ctx.userId, input.templateId);
    await bumpTemplate(tx, ctx.userId, input.templateId, input.baseVersion);
    const have = new Set((before?.exercises ?? []).map((e) => e.rowId));
    if (input.orderedIds.length !== have.size || !input.orderedIds.every((id) => have.has(id))) {
      throw new InvalidInputError("The new order must list each exercise exactly once.");
    }
    await Promise.all(
      input.orderedIds.map((id, order) =>
        tx.sessionTemplateExercise.updateMany({ where: { id, userId: ctx.userId, sessionTemplateId: input.templateId }, data: { order } }),
      ),
    );
    return auditTemplate(tx, ctx.userId, input.templateId, before);
  });
}
