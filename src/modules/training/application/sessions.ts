import { readFlow, workoutTitle, logWorkoutSchema, type FlowResult, type WorkoutLogInput } from "../domain/flow";
import { requireExercises } from "./exercises";
import { getPlanForDate } from "./programme";
import { plannedToInstant } from "@/lib/time";
import { uuidv7 } from "uuidv7";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { resolveAt } from "@/lib/at";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, InvalidTransitionError, NotFoundError } from "@/lib/errors";
import { fromDbDate, toDbDate } from "@/lib/local-date";
import { completeActivity, completeNow, pauseActivity, resumeActivity, startActivity } from "@/modules/day";
import { adjustSets, weekNumberOn } from "../domain/programme";
import { pace, type Pace } from "../domain/run";
import {
  activeSeconds,
  transitionSession,
  type SessionAction,
  type SessionPatch,
  type SessionState,
} from "../domain/session";
import {
  detectPRs,
  sessionVolume,
  suggestProgression,
  type PersonalRecordHit,
  type ProgressionRule,
  type ProgressionSuggestion,
  type SetLike,
} from "../domain/strength";
import {
  addExerciseToSessionSchema,
  deleteSetSchema,
  finishSessionSchema,
  listHistorySchema,
  listPersonalRecordsSchema,
  logSetSchema,
  noteSessionExerciseSchema,
  reorderSessionExercisesSchema,
  sessionIdSchema,
  sessionRefSchema,
  startSessionForActivitySchema,
  startSessionSchema,
  substituteExerciseSchema,
  updateSetSchema,
  type AddExerciseToSessionInput,
  type DeleteSetInput,
  type FinishSessionInput,
  type ListHistoryInput,
  type LogSetInput,
  type NoteSessionExerciseInput,
  type ReorderSessionExercisesInput,
  type SessionRefInput,
  type StartSessionForActivityInput,
  type StartSessionInput,
  type SubstituteExerciseInput,
  type UpdateSetInput,
} from "../schemas";

type Tx = Prisma.TransactionClient;
type Json = Record<string, unknown>;
const json = (v: unknown) => v as Prisma.InputJsonValue;
const PR_SET_KINDS = ["working", "failure"] as const;
const CATEGORY_KIND: Record<string, string> = { gym: "gym", run: "run", yoga: "yoga", mobility: "mobility", breathwork: "breathwork" };

export type ExerciseTarget = {
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSec: number | null;
  rpe: number | null;
  restSec: number;
  rule: ProgressionRule | null;
};

export type SetView = {
  id: string;
  setIndex: number;
  kind: string;
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rpe: number | null;
  notes: string | null;
  version: number;
  completedAt: string;
};

export type SessionExerciseView = {
  id: string;
  exerciseId: string;
  name: string;
  slug?: string | null;
  kind: string;
  loadType: string;
  primaryMuscles: string[];
  equipment: string | null;
  instructions: string | null;
  cautions: string | null;
  isUnilateral: boolean;
  order: number;
  version: number;
  notes: string | null;
  substitutedFrom: { id: string; name: string } | null;
  target: ExerciseTarget | null;
  sets: SetView[];
  previous: { localDate: string; sets: { reps: number | null; weightKg: number | null; durationSec: number | null; rpe: number | null }[] } | null;
  records: { type: string; qualifier: string; value: number; unit: string }[];
  suggestion: ProgressionSuggestion | null;
};

export type GuidedStepView = {
  exerciseId: string;
  slug?: string;
  name: string;
  kind: string;
  durationSec: number;
  notes?: string;
  instructions: string | null;
  cautions: string | null;
  pacing?: { inSec: number; outSec: number };
};

export type SessionView = {
  id: string;
  kind: string;
  status: string;
  localDate: string;
  startedAt: string;
  endedAt: string | null;
  pausedMs: number;
  pausedAt: string | null;
  version: number;
  rpe: number | null;
  notes: string | null;
  discomfortNote: string | null;
  templateId: string | null;
  templateName: string | null;
  weekNumber: number | null;
  /** Run: { blocks, repeat?, runType? }. Guided: { steps }. Gym: { volumeFactor? }. */
  prescription: Json | null;
  steps: GuidedStepView[];
  flowGuides?: { id: string; slug: string | null; kind: string; instructions: string | null; cautions: string | null }[];
  run: { environment: string | null; runType: string | null; distanceM: number | null; durationSec: number | null; avgHr: number | null; maxHr: number | null; surface: string | null } | null;
  exercises: SessionExerciseView[];
  intervals: { order: number; type: string; plannedSec: number; actualSec: number | null }[];
  activity: { id: string; version: number; status: string } | null;
};

export type SessionRef = { id: string; kind: string; status: string; created: boolean };

const PAUSED_KEY = "_pausedAt";
const parseJson = (v: unknown): Json | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : null);
const pausedAtOf = (prescription: unknown): Date | null => {
  const raw = parseJson(prescription)?.[PAUSED_KEY];
  const d = typeof raw === "string" ? new Date(raw) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
function withPaused(prescription: unknown, pausedAt: Date | null): Prisma.InputJsonValue {
  const { [PAUSED_KEY]: _drop, ...rest } = parseJson(prescription) ?? {};
  void _drop;
  return json(pausedAt ? { ...rest, [PAUSED_KEY]: pausedAt.toISOString() } : rest);
}
function publicPrescription(prescription: unknown): Json | null {
  const p = parseJson(prescription);
  if (!p) return null;
  const { [PAUSED_KEY]: _drop, ...rest } = p;
  void _drop;
  return rest;
}

function stateOf(s: { status: string; startedAt: Date; endedAt: Date | null; pausedMs: number; prescription: unknown }): SessionState {
  return { status: s.status as SessionState["status"], startedAt: s.startedAt, endedAt: s.endedAt, pausedMs: s.pausedMs, pausedAt: pausedAtOf(s.prescription) };
}

function parseTarget(v: unknown): ExerciseTarget | null {
  const t = parseJson(v);
  if (!t) return null;
  const num = (x: unknown) => (typeof x === "number" ? x : null);
  const rule = parseJson(t.rule);
  return {
    sets: num(t.sets) ?? 3,
    repsMin: num(t.repsMin),
    repsMax: num(t.repsMax),
    durationSec: num(t.durationSec),
    rpe: num(t.rpe),
    restSec: num(t.restSec) ?? 90,
    rule: rule && rule.type === "double_progression" && typeof rule.incrementKg === "number"
      ? { type: "double_progression", incrementKg: rule.incrementKg, maxRpe: num(rule.maxRpe) ?? 8, ...(num(rule.maxWeightKg) ? { maxWeightKg: num(rule.maxWeightKg) as number } : {}) }
      : null,
  };
}

const toSetView = (s: { id: string; setIndex: number; kind: string; reps: number | null; weightKg: number | null; durationSec: number | null; distanceM: number | null; rpe: number | null; notes: string | null; version: number; completedAt: Date }): SetView => ({
  id: s.id, setIndex: s.setIndex, kind: s.kind, reps: s.reps, weightKg: s.weightKg, durationSec: s.durationSec,
  distanceM: s.distanceM, rpe: s.rpe, notes: s.notes, version: s.version, completedAt: s.completedAt.toISOString(),
});

// ── Activity sync (via the day module, outside our transaction) ─────────────

type LinkedActivity = { id: string; version: number; status: string; plannedStartMinute: number; plannedEndMinute: number };

async function linkedActivity(userId: string, sessionId: string): Promise<LinkedActivity | null> {
  return db.plannedActivity.findFirst({
    where: { userId, trainingSessionId: sessionId, deletedAt: null },
    select: { id: true, version: true, status: true, plannedStartMinute: true, plannedEndMinute: true },
  });
}

/** Runs a day-module transition on the session's activity; retries once on a version conflict. */
async function syncActivity(ctx: Ctx, sessionId: string, fn: (a: LinkedActivity) => Promise<unknown> | null): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const a = await linkedActivity(ctx.userId, sessionId);
    if (!a) return false;
    const run = fn(a);
    if (!run) return false;
    try {
      await run;
      return true;
    } catch (err) {
      if (err instanceof ConflictError && attempt === 0) continue;
      if (err instanceof ConflictError || err instanceof InvalidTransitionError) return false;
      throw err;
    }
  }
  return false;
}

// ── Starting a session ──────────────────────────────────────────────────────

type ResolvedTemplate = { id: string; prescription: Json | null; weekNumber: number | null; planId: string | null };

// Morning breathing and mobility are part of the daily routine. Pausing or replacing a lifting
// programme should not remove the guide for these independent activities.
async function independentGuide(ctx: Ctx, kind: string): Promise<ResolvedTemplate | null> {
  if (kind !== "breathwork" && kind !== "mobility") return null;
  const guides = await db.sessionTemplate.findMany({
    where: {
      userId: ctx.userId, kind, deletedAt: null,
      plan: { userId: ctx.userId, deletedAt: null, status: { in: ["paused", "archived", "completed"] } },
    },
    orderBy: { createdAt: "desc" }, take: 20,
    select: { id: true, prescription: true },
  });
  const guide = guides.find((item) => Array.isArray(parseJson(item.prescription)?.steps));
  return guide ? { id: guide.id, prescription: parseJson(guide.prescription), weekNumber: null, planId: null } : null;
}

/** Template + that week's prescription for a kind on a date: scheduled first, then any plan template of that kind. */
export async function resolveTemplateFor(ctx: Ctx, localDate: string, kind: string, planRequest = getPlanForDate(ctx, localDate)): Promise<ResolvedTemplate | null> {
  const plan = await planRequest;
  if (!plan) return independentGuide(ctx, kind);
  const weekNumber = weekNumberOn(fromDbDate(plan.startDate), localDate, plan.weeks);
  const dow = toDbDate(localDate).getUTCDay();
  const week = weekNumber
    ? await db.trainingWeek.findFirst({
        where: { planId: plan.id, userId: ctx.userId, weekNumber },
        include: { sessions: { include: { sessionTemplate: { select: { id: true, kind: true, deletedAt: true, prescription: true } } } } },
      })
    : null;
  const live = (week?.sessions ?? []).filter((s) => !s.sessionTemplate.deletedAt && s.sessionTemplate.kind === kind);
  const scheduled = live.find((s) => s.dayOfWeek === dow) ?? live.find((s) => !readFlow(s.sessionTemplate.prescription));
  if (scheduled) {
    return { id: scheduled.sessionTemplateId, prescription: parseJson(scheduled.prescription) ?? parseJson(scheduled.sessionTemplate.prescription), weekNumber, planId: plan.id };
  }
  if (kind === "gym") return null;
  const t = await db.sessionTemplate.findFirst({ where: { userId: ctx.userId, planId: plan.id, kind: kind as never, deletedAt: null }, orderBy: { createdAt: "asc" } });
  return t && !readFlow(t.prescription) ? { id: t.id, prescription: parseJson(t.prescription), weekNumber, planId: plan.id } : independentGuide(ctx, kind);
}

async function createSession(ctx: Ctx, input: ReturnType<typeof startSessionSchema.parse>, resolved: ResolvedTemplate | null): Promise<{ id: string; created: boolean }> {
  const now = new Date();
  const template = input.sessionTemplateId
    ? await db.sessionTemplate.findFirst({
        where: { id: input.sessionTemplateId, userId: ctx.userId, deletedAt: null },
        include: { exercises: { orderBy: { order: "asc" } } },
      })
    : null;
  if (input.sessionTemplateId && !template) throw new NotFoundError("SessionTemplate");
  if (template && template.kind !== input.kind) throw new InvalidInputError("That template is for a different kind of session.");

  const trainingPlanId = resolved ? resolved.planId : template?.planId;
  const plan = trainingPlanId
    ? await db.trainingPlan.findFirst({ where: { id: trainingPlanId, userId: ctx.userId, deletedAt: null } })
    : template ? null : await getPlanForDate(ctx, input.localDate);
  const basePrescription = resolved?.prescription ?? parseJson(template?.prescription) ?? null;
  let prescription: Json | null = basePrescription;
  if (template && Array.isArray(basePrescription?.steps)) {
    const steps = basePrescription.steps as Json[];
    const lib = await db.exercise.findMany({
      where: { id: { in: steps.map((s) => String(s.exerciseId)) }, OR: [{ userId: null }, { userId: ctx.userId }] },
      select: { id: true, name: true, kind: true, instructions: true, cautions: true },
    });
    const byId = new Map(lib.map((e) => [e.id, e]));
    prescription = {
      steps: steps.flatMap((s) => {
        const e = byId.get(String(s.exerciseId));
        if (!e) return [];
        return [{ ...s, name: e.name, kind: e.kind, instructions: e.instructions, cautions: e.cautions } satisfies Json];
      }),
    };
  }
  const volumeFactor = typeof prescription?.volumeFactor === "number" ? (prescription.volumeFactor as number) : null;

  try {
    return await db.$transaction(
      async (tx) => {
        if (template) {
          const key = `${ctx.userId}:workout:${template.id}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
          const open = await tx.trainingSession.findFirst({
            where: { userId: ctx.userId, sessionTemplateId: template.id, localDate: toDbDate(input.localDate), deletedAt: null, status: "in_progress" },
            select: { id: true },
          });
          if (open) {
            if (input.plannedActivityId) {
              const linked = await tx.plannedActivity.findFirst({
                where: { userId: ctx.userId, trainingSessionId: open.id, deletedAt: null }, select: { id: true },
              });
              if (!linked) await tx.plannedActivity.updateMany({
                where: { id: input.plannedActivityId, userId: ctx.userId, deletedAt: null },
                data: { trainingSessionId: open.id },
              });
            }
            return { id: open.id, created: false };
          }
        }

        await tx.trainingSession.create({
          data: {
            id: input.id,
            userId: ctx.userId,
            sessionTemplateId: template?.id ?? null,
            planId: plan?.id ?? null,
            weekNumber: plan ? weekNumberOn(fromDbDate(plan.startDate), input.localDate, plan.weeks) : null,
            kind: input.kind,
            localDate: toDbDate(input.localDate),
            startedAt: now,
            status: "in_progress",
            ...(prescription ? { prescription: json(prescription) } : {}),
            ...(input.kind === "run" ? { runType: parseRunType(prescription) } : {}),
          },
        });
        if (template && template.exercises.length) {
          await tx.sessionExercise.createMany({
            data: template.exercises.map((e, order) => ({
              id: uuidv7(),
              userId: ctx.userId,
              sessionId: input.id,
              exerciseId: e.exerciseId,
              order,
              notes: e.notes,
              target: json({
                sets: adjustSets(e.targetSets, volumeFactor),
                repsMin: e.targetRepsMin,
                repsMax: e.targetRepsMax,
                durationSec: e.targetDurationSec,
                rpe: e.targetRpe,
                restSec: e.restSec,
                rule: e.progressionRule ?? null,
              }),
            })),
          });
        }
        if (input.plannedActivityId) {
          await tx.plannedActivity.updateMany({
            where: { id: input.plannedActivityId, userId: ctx.userId, deletedAt: null },
            data: { trainingSessionId: input.id },
          });
        }
        return { id: input.id, created: true };
      },
      { timeout: 20_000, maxWait: 10_000 },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return { id: input.id, created: false }; // concurrent start with the same id
    throw err;
  }
}

function parseRunType(prescription: Json | null): "easy" | "run_walk" | "tempo" | "long" | "recovery" | null {
  const t = prescription?.runType;
  return t === "easy" || t === "run_walk" || t === "tempo" || t === "long" || t === "recovery" ? t : "run_walk";
}

/** Idempotent by `id`. Snapshots the template, links and starts the planned activity. */
export async function startSession(ctx: Ctx, rawInput: StartSessionInput): Promise<SessionRef> {
  const input = startSessionSchema.parse(rawInput);
  if (input.kind === "rest") throw new InvalidInputError("A rest day can't be started as a session.");

  const existing = await db.trainingSession.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null }, select: { id: true, kind: true, status: true } });
  if (existing) return { ...existing, created: false };

  if (input.plannedActivityId) {
    const activity = await db.plannedActivity.findFirst({
      where: { id: input.plannedActivityId, userId: ctx.userId, deletedAt: null },
      select: { trainingSessionId: true },
    });
    if (!activity) throw new NotFoundError("PlannedActivity");
    if (activity.trainingSessionId) {
      const linked = await db.trainingSession.findFirst({
        where: { id: activity.trainingSessionId, userId: ctx.userId, deletedAt: null },
        select: { id: true, kind: true, status: true },
      });
      if (linked?.status === "in_progress") return { ...linked, created: false };
      if (linked?.status === "completed") throw new InvalidInputError("That activity already has a finished session.");
    }
  }

  let resolved: ResolvedTemplate | null = null;
  if (input.sessionTemplateId) {
    const scheduled = await resolveTemplateFor(ctx, input.localDate, input.kind);
    resolved = scheduled?.id === input.sessionTemplateId ? scheduled : null;
  }
  const { id, created } = await createSession(ctx, input, resolved);

  if (input.plannedActivityId) {
    await syncActivity(ctx, id, (a) => (a.status === "upcoming" ? startActivity(ctx, { id: a.id, baseVersion: a.version }) : null));
  }
  const row = await db.trainingSession.findFirstOrThrow({ where: { id, userId: ctx.userId }, select: { id: true, kind: true, status: true } });
  return { ...row, created };
}

/** Resolves the kind from the activity's category and today's scheduled template, then starts the session. */
export async function startSessionForActivity(ctx: Ctx, rawInput: StartSessionForActivityInput): Promise<SessionRef> {
  const { activityId, sessionId } = startSessionForActivitySchema.parse(rawInput);
  const activity = await db.plannedActivity.findFirst({
    where: { id: activityId, userId: ctx.userId, deletedAt: null },
    include: { dailyPlan: { select: { localDate: true } } },
  });
  if (!activity) throw new NotFoundError("PlannedActivity");
  const kind = CATEGORY_KIND[activity.category];
  if (!kind) throw new InvalidInputError("This activity isn't a training session.");
  const localDate = fromDbDate(activity.dailyPlan.localDate);
  const resolved = await resolveTemplateFor(ctx, localDate, kind);
  return startSession(ctx, {
    id: sessionId,
    localDate,
    kind: kind as StartSessionInput["kind"],
    sessionTemplateId: resolved?.id ?? null,
    plannedActivityId: activityId,
  });
}

// ── Reading a session ───────────────────────────────────────────────────────

async function previousFor(userId: string, exerciseId: string, sessionId: string) {
  const prev = await db.sessionExercise.findFirst({
    where: { userId, exerciseId, deletedAt: null, session: { userId, deletedAt: null, status: "completed", id: { not: sessionId } } },
    orderBy: { session: { startedAt: "desc" } },
    select: {
      session: { select: { localDate: true } },
      sets: { where: { deletedAt: null, kind: { in: [...PR_SET_KINDS] } }, orderBy: { setIndex: "asc" }, select: { reps: true, weightKg: true, durationSec: true, rpe: true } },
    },
  });
  return prev && prev.sets.length ? { localDate: fromDbDate(prev.session.localDate), sets: prev.sets } : null;
}

export async function getSession(ctx: Ctx, rawId: string): Promise<SessionView> {
  const { id } = sessionIdSchema.parse({ id: rawId });
  const s = await db.trainingSession.findFirst({
    where: { id, userId: ctx.userId, deletedAt: null },
    include: {
      sessionTemplate: { select: { name: true } },
      intervals: { orderBy: { order: "asc" } },
      exercises: {
        where: { deletedAt: null },
        orderBy: { order: "asc" },
        include: {
          exercise: true,
          substitutedFrom: { select: { id: true, name: true } },
          sets: { where: { deletedAt: null }, orderBy: { setIndex: "asc" } },
        },
      },
    },
  });
  if (!s) throw new NotFoundError("TrainingSession");

  const exerciseIds = [...new Set(s.exercises.map((e) => e.exerciseId))];
  const flowIds = [...new Set(readFlow(s.prescription)?.steps.flatMap((step) => step.exerciseId ? [step.exerciseId] : []) ?? [])];
  const [records, previous, activity, flowGuides] = await Promise.all([
    exerciseIds.length ? db.personalRecord.findMany({ where: { userId: ctx.userId, exerciseId: { in: exerciseIds } } }) : [],
    Promise.all(exerciseIds.map(async (eid) => [eid, await previousFor(ctx.userId, eid, s.id)] as const)),
    linkedActivity(ctx.userId, s.id),
    flowIds.length ? db.exercise.findMany({
      where: { id: { in: flowIds }, OR: [{ userId: null }, { userId: ctx.userId }] },
      select: { id: true, slug: true, kind: true, instructions: true, cautions: true },
    }) : [],
  ]);
  const prevBy = new Map(previous);
  const prescription = publicPrescription(s.prescription);
  const steps = Array.isArray(prescription?.steps) ? (prescription.steps as Json[]).map(toStepView) : [];

  const exercises = s.exercises.map((e): SessionExerciseView => {
    const target = parseTarget(e.target);
    const prev = prevBy.get(e.exerciseId) ?? null;
    return {
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.exercise.name,
      slug: e.exercise.slug,
      kind: e.exercise.kind,
      loadType: e.exercise.loadType,
      primaryMuscles: e.exercise.primaryMuscles,
      equipment: e.exercise.equipment,
      instructions: e.exercise.instructions,
      cautions: e.exercise.cautions,
      isUnilateral: e.exercise.isUnilateral,
      order: e.order,
      version: e.version,
      notes: e.notes,
      substitutedFrom: e.substitutedFrom,
      target,
      sets: e.sets.map(toSetView),
      previous: prev,
      records: records.filter((r) => r.exerciseId === e.exerciseId).map((r) => ({ type: r.type, qualifier: r.qualifier, value: r.value, unit: r.unit })),
      suggestion:
        prev && target
          ? suggestProgression(prev.sets, { sets: target.sets, repsMin: target.repsMin, repsMax: target.repsMax, durationSec: target.durationSec }, target.rule)
          : null,
    };
  });

  return {
    id: s.id,
    kind: s.kind,
    status: s.status,
    localDate: fromDbDate(s.localDate),
    startedAt: s.startedAt.toISOString(),
    endedAt: s.endedAt?.toISOString() ?? null,
    pausedMs: s.pausedMs,
    pausedAt: pausedAtOf(s.prescription)?.toISOString() ?? null,
    version: s.version,
    rpe: s.rpe,
    notes: s.notes,
    discomfortNote: s.discomfortNote,
    templateId: s.sessionTemplateId,
    templateName: workoutTitle(s.prescription) ?? s.sessionTemplate?.name ?? null,
    weekNumber: s.weekNumber,
    prescription,
    steps,
    flowGuides,
    run:
      s.kind === "run"
        ? { environment: s.runEnvironment, runType: s.runType, distanceM: s.distanceM, durationSec: s.durationSec, avgHr: s.avgHr, maxHr: s.maxHr, surface: s.surface }
        : null,
    exercises,
    intervals: s.intervals.map((i) => ({ order: i.order, type: i.type, plannedSec: i.plannedSec, actualSec: i.actualSec })),
    activity: activity ? { id: activity.id, version: activity.version, status: activity.status } : null,
  };
}

function toStepView(s: Json): GuidedStepView {
  const pacing = parseJson(s.pacing);
  return {
    exerciseId: String(s.exerciseId),
    ...(typeof s.slug === "string" ? { slug: s.slug } : {}),
    name: String(s.name ?? ""),
    kind: String(s.kind ?? ""),
    durationSec: typeof s.durationSec === "number" ? s.durationSec : 60,
    ...(typeof s.notes === "string" ? { notes: s.notes } : {}),
    instructions: typeof s.instructions === "string" ? s.instructions : null,
    cautions: typeof s.cautions === "string" ? s.cautions : null,
    ...(pacing && typeof pacing.inSec === "number" && typeof pacing.outSec === "number" ? { pacing: { inSec: pacing.inSec, outSec: pacing.outSec } } : {}),
  };
}

// ── Sets and exercises ──────────────────────────────────────────────────────

async function ownedOpenSession(tx: Tx, userId: string, sessionId: string) {
  const s = await tx.trainingSession.findFirst({ where: { id: sessionId, userId, deletedAt: null } });
  if (!s) throw new NotFoundError("TrainingSession");
  if (s.status !== "in_progress") throw new InvalidInputError("This session has already ended.");
  return s;
}

async function historyFor(tx: Tx, userId: string, exerciseId: string, currentSessionId: string | null, excludeSetId?: string): Promise<SetLike[]> {
  return tx.exerciseSet.findMany({
    where: {
      userId,
      deletedAt: null,
      kind: { in: [...PR_SET_KINDS] },
      ...(excludeSetId ? { id: { not: excludeSetId } } : {}),
      sessionExercise: {
        exerciseId,
        deletedAt: null,
        session: {
          deletedAt: null,
          userId,
          OR: [{ status: "completed", ...(currentSessionId ? { id: { not: currentSessionId } } : {}) }, ...(currentSessionId ? [{ id: currentSessionId }] : [])],
        },
      },
    },
    select: { weightKg: true, reps: true, durationSec: true, rpe: true },
  });
}

export async function logSet(ctx: Ctx, rawInput: LogSetInput): Promise<{ set: SetView; prs: PersonalRecordHit[] }> {
  const input = logSetSchema.parse(rawInput);
  const existing = await db.exerciseSet.findFirst({ where: { id: input.id, userId: ctx.userId } });
  if (existing) return { set: toSetView(existing), prs: [] };
  try {
    return await db.$transaction(async (tx) => {
      const se = await tx.sessionExercise.findFirst({ where: { id: input.sessionExerciseId, userId: ctx.userId, deletedAt: null } });
      if (!se) throw new NotFoundError("SessionExercise");
      await ownedOpenSession(tx, ctx.userId, se.sessionId);
      const last = await tx.exerciseSet.aggregate({ where: { userId: ctx.userId, sessionExerciseId: se.id }, _max: { setIndex: true } });
      const row = await tx.exerciseSet.create({
        data: {
          id: input.id,
          userId: ctx.userId,
          sessionExerciseId: se.id,
          setIndex: (last._max.setIndex ?? -1) + 1,
          kind: input.kind,
          reps: input.reps,
          weightKg: input.weightKg,
          durationSec: input.durationSec,
          distanceM: input.distanceM,
          rpe: input.rpe,
          notes: input.notes,
          completedAt: resolveAt(input.at),
        },
      });
      let prs: PersonalRecordHit[] = [];
      if (input.kind === "working" || input.kind === "failure") {
        const history = await historyFor(tx, ctx.userId, se.exerciseId, se.sessionId, row.id);
        prs = detectPRs(history, row).filter((p) => p.previous != null);
      }
      return { set: toSetView(row), prs };
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const again = await db.exerciseSet.findFirstOrThrow({ where: { id: input.id, userId: ctx.userId } });
      return { set: toSetView(again), prs: [] };
    }
    throw err;
  }
}

async function loadSet(tx: Tx, userId: string, id: string, baseVersion: number) {
  const set = await tx.exerciseSet.findFirst({ where: { id, userId, deletedAt: null }, include: { sessionExercise: { select: { sessionId: true } } } });
  if (!set) throw new NotFoundError("ExerciseSet");
  if (set.version !== baseVersion) throw new ConflictError("ExerciseSet", id, set.version);
  await ownedOpenSession(tx, userId, set.sessionExercise.sessionId);
  return set;
}

export async function updateSet(ctx: Ctx, rawInput: UpdateSetInput): Promise<SetView> {
  const { id, baseVersion, patch } = updateSetSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    await loadSet(tx, ctx.userId, id, baseVersion);
    const res = await tx.exerciseSet.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { ...patch, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("ExerciseSet", id, baseVersion + 1);
    return toSetView(await tx.exerciseSet.findFirstOrThrow({ where: { id, userId: ctx.userId } }));
  });
}

/** Soft delete with an audit entry. */
export async function deleteSet(ctx: Ctx, rawInput: DeleteSetInput): Promise<{ id: string }> {
  const { id, baseVersion } = deleteSetSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await loadSet(tx, ctx.userId, id, baseVersion);
    const res = await tx.exerciseSet.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("ExerciseSet", id, baseVersion + 1);
    await writeAudit(tx, { userId: ctx.userId, entity: "exercise_set", entityId: id, action: "delete", before, actor: "user" });
    return { id };
  });
}

/** Adds a library exercise to a running session (idempotent by `id`). */
export async function addExerciseToSession(ctx: Ctx, rawInput: AddExerciseToSessionInput): Promise<{ id: string }> {
  const input = addExerciseToSessionSchema.parse(rawInput);
  const have = await db.sessionExercise.findFirst({ where: { id: input.id, userId: ctx.userId }, select: { id: true } });
  if (have) return { id: have.id };
  return db.$transaction(async (tx) => {
    await ownedOpenSession(tx, ctx.userId, input.sessionId);
    const ex = await tx.exercise.findFirst({ where: { id: input.exerciseId, deletedAt: null, OR: [{ userId: null }, { userId: ctx.userId }] } });
    if (!ex) throw new InvalidInputError("That exercise isn't available.");
    const last = await tx.sessionExercise.aggregate({ where: { userId: ctx.userId, sessionId: input.sessionId }, _max: { order: true } });
    const timed = ex.loadType === "time";
    await tx.sessionExercise.create({
      data: {
        id: input.id,
        userId: ctx.userId,
        sessionId: input.sessionId,
        exerciseId: ex.id,
        order: (last._max.order ?? -1) + 1,
        target: json({
          sets: 3,
          repsMin: timed ? null : 8,
          repsMax: timed ? null : 12,
          durationSec: timed ? 30 : null,
          rpe: 7,
          restSec: ex.defaultRestSec ?? 90,
          rule: ex.loadType === "weight" ? { type: "double_progression", incrementKg: 2.5, maxRpe: 8 } : null,
        }),
      },
    });
    return { id: input.id };
  });
}

/** Swaps the exercise, remembering the original. Only before any set is logged on it. */
export async function substituteExercise(ctx: Ctx, rawInput: SubstituteExerciseInput): Promise<{ id: string }> {
  const input = substituteExerciseSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const se = await tx.sessionExercise.findFirst({ where: { id: input.sessionExerciseId, userId: ctx.userId, deletedAt: null } });
    if (!se) throw new NotFoundError("SessionExercise");
    if (se.version !== input.baseVersion) throw new ConflictError("SessionExercise", se.id, se.version);
    await ownedOpenSession(tx, ctx.userId, se.sessionId);
    const logged = await tx.exerciseSet.count({ where: { userId: ctx.userId, sessionExerciseId: se.id, deletedAt: null } });
    if (logged > 0) throw new InvalidInputError("Sets are already logged for this exercise. Add the other exercise instead.");
    const ex = await tx.exercise.findFirst({ where: { id: input.newExerciseId, deletedAt: null, OR: [{ userId: null }, { userId: ctx.userId }] } });
    if (!ex) throw new InvalidInputError("That exercise isn't available.");
    const res = await tx.sessionExercise.updateMany({
      where: { id: se.id, userId: ctx.userId, version: input.baseVersion },
      data: { exerciseId: ex.id, substitutedFromExerciseId: se.substitutedFromExerciseId ?? se.exerciseId, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("SessionExercise", se.id, input.baseVersion + 1);
    return { id: se.id };
  });
}

export async function reorderSessionExercises(ctx: Ctx, rawInput: ReorderSessionExercisesInput): Promise<{ ok: true }> {
  const input = reorderSessionExercisesSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    await ownedOpenSession(tx, ctx.userId, input.sessionId);
    const rows = await tx.sessionExercise.findMany({ where: { userId: ctx.userId, sessionId: input.sessionId, deletedAt: null }, select: { id: true } });
    const have = new Set(rows.map((r) => r.id));
    if (input.orderedIds.length !== have.size || !input.orderedIds.every((id) => have.has(id))) {
      throw new InvalidInputError("The new order must list each exercise exactly once.");
    }
    await Promise.all(
      input.orderedIds.map((id, order) => tx.sessionExercise.updateMany({ where: { id, userId: ctx.userId, sessionId: input.sessionId }, data: { order } })),
    );
    return { ok: true as const };
  });
}

export async function noteSessionExercise(ctx: Ctx, rawInput: NoteSessionExerciseInput): Promise<{ ok: true }> {
  const input = noteSessionExerciseSchema.parse(rawInput);
  const res = await db.sessionExercise.updateMany({
    where: { id: input.sessionExerciseId, userId: ctx.userId, deletedAt: null },
    data: { notes: input.notes || null, version: { increment: 1 } },
  });
  if (res.count === 0) throw new NotFoundError("SessionExercise");
  return { ok: true };
}

// ── Lifecycle ───────────────────────────────────────────────────────────────

async function commitSessionPatch(ctx: Ctx, input: SessionRefInput, action: SessionAction) {
  const now = resolveAt(input.at);
  const s = await db.trainingSession.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
  if (!s) throw new NotFoundError("TrainingSession");
  if (s.version !== input.baseVersion) throw new ConflictError("TrainingSession", s.id, s.version);
  const patch: SessionPatch = transitionSession(action, stateOf(s), now);
  const data: Prisma.TrainingSessionUpdateManyMutationInput = { version: { increment: 1 } };
  if (patch.status) data.status = patch.status;
  if (patch.endedAt !== undefined) data.endedAt = patch.endedAt;
  if (patch.pausedMs !== undefined) data.pausedMs = patch.pausedMs;
  data.prescription = withPaused(s.prescription, patch.pausedAt === undefined ? pausedAtOf(s.prescription) : patch.pausedAt);
  const res = await db.trainingSession.updateMany({
    where: { id: s.id, userId: ctx.userId, version: input.baseVersion, status: "in_progress" },
    data,
  });
  if (res.count === 0) throw new ConflictError("TrainingSession", s.id, input.baseVersion + 1);
  return { before: s, patch };
}

async function sessionState(ctx: Ctx, id: string) {
  const s = await db.trainingSession.findFirstOrThrow({ where: { id, userId: ctx.userId }, select: { version: true, status: true } });
  return s;
}

export async function pauseSession(ctx: Ctx, raw: SessionRefInput) {
  const input = sessionRefSchema.parse(raw);
  await commitSessionPatch(ctx, input, "pause");
  await syncActivity(ctx, input.id, (a) => (a.status === "in_progress" ? pauseActivity(ctx, { id: a.id, baseVersion: a.version, at: input.at }) : null));
  return sessionState(ctx, input.id);
}

export async function resumeSession(ctx: Ctx, raw: SessionRefInput) {
  const input = sessionRefSchema.parse(raw);
  await commitSessionPatch(ctx, input, "resume");
  await syncActivity(ctx, input.id, (a) => (a.status === "paused" ? resumeActivity(ctx, { id: a.id, baseVersion: a.version, at: input.at }) : null));
  return sessionState(ctx, input.id);
}

/** Abandons the session. The linked activity keeps its state but is unlinked so it can be restarted. */
export async function abandonSession(ctx: Ctx, raw: SessionRefInput) {
  const input = sessionRefSchema.parse(raw);
  await commitSessionPatch(ctx, input, "abandon");
  await db.plannedActivity.updateMany({ where: { userId: ctx.userId, trainingSessionId: input.id }, data: { trainingSessionId: null } });
  return sessionState(ctx, input.id);
}

export type SessionPr = { exerciseId: string; exerciseName: string; type: string; qualifier: string; value: number; unit: string };

export type SessionSummary = {
  sessionId: string;
  kind: string;
  templateName: string | null;
  localDate: string;
  durationSec: number;
  volumeKg: number | null;
  setCount: number;
  exerciseCount: number;
  rpe: number | null;
  prs: SessionPr[];
  run: { distanceM: number | null; durationSec: number | null; pace: Pace | null; avgHr: number | null; maxHr: number | null; environment: string | null; surface: string | null } | null;
  /** False when the linked activity could not be completed automatically. */
  activitySynced: boolean;
};

/** Records PRs for the sets of one session, relative to every earlier completed session. */
async function materialisePRs(tx: Tx, userId: string, sessionId: string, endedAt: Date) {
  const exercises = await tx.sessionExercise.findMany({
    where: { userId, sessionId, deletedAt: null },
    include: { sets: { where: { deletedAt: null, kind: { in: [...PR_SET_KINDS] } }, orderBy: { setIndex: "asc" } } },
  });
  const withSets = exercises.filter((e) => e.sets.length);
  if (!withSets.length) return;
  const existing = await tx.personalRecord.findMany({ where: { userId, exerciseId: { in: withSets.map((e) => e.exerciseId) } } });
  const best = new Map<string, { exerciseId: string; type: PersonalRecordHit["type"]; qualifier: string; value: number; unit: string; setId: string }>();
  for (const e of withSets) {
    const running = await tx.exerciseSet.findMany({
      where: {
        userId,
        deletedAt: null,
        kind: { in: [...PR_SET_KINDS] },
        sessionExercise: { exerciseId: e.exerciseId, deletedAt: null, session: { userId, deletedAt: null, status: "completed", id: { not: sessionId } } },
      },
      select: { weightKg: true, reps: true, durationSec: true },
    });
    const pool: SetLike[] = [...running];
    for (const set of e.sets) {
      for (const hit of detectPRs(pool, set)) {
        const key = `${e.exerciseId}|${hit.type}|${hit.qualifier}`;
        const cur = best.get(key);
        if (!cur || hit.value > cur.value) best.set(key, { exerciseId: e.exerciseId, type: hit.type, qualifier: hit.qualifier, value: hit.value, unit: hit.unit, setId: set.id });
      }
      pool.push(set);
    }
  }
  for (const b of best.values()) {
    const prior = existing.find((r) => r.exerciseId === b.exerciseId && r.type === b.type && r.qualifier === b.qualifier);
    if (prior && prior.value >= b.value) continue;
    await tx.personalRecord.upsert({
      where: { userId_exerciseId_type_qualifier: { userId, exerciseId: b.exerciseId, type: b.type, qualifier: b.qualifier } },
      create: { userId, exerciseId: b.exerciseId, type: b.type, qualifier: b.qualifier, value: b.value, unit: b.unit, achievedAt: endedAt, setId: b.setId, sessionId },
      update: { value: b.value, unit: b.unit, achievedAt: endedAt, setId: b.setId, sessionId },
    });
  }
}

export async function writeWorkoutSets(
  tx: Tx,
  userId: string,
  sessionId: string,
  endedAt: Date,
  entries: { exerciseId: string; restSec?: number | null; sets: Pick<FlowResult, "reps" | "weightKg" | "durationSec">[] }[],
) {
  const exercises = entries.map((entry, order) => ({ id: uuidv7(), userId, sessionId, exerciseId: entry.exerciseId, order,
    notes: entry.restSec == null ? undefined : `Rest after set: ${entry.restSec} s`,
  }));
  if (!exercises.length) return;
  await tx.sessionExercise.createMany({ data: exercises });
  await tx.exerciseSet.createMany({
    data: entries.flatMap(({ sets }, order) => sets.map((values, setIndex) => ({
      id: uuidv7(), userId, sessionExerciseId: exercises[order].id, setIndex, completedAt: endedAt, ...values,
    }))),
  });
}

export async function logCompletedWorkout(ctx: Ctx, raw: WorkoutLogInput, now = new Date()) {
  const input = logWorkoutSchema.parse(raw);
  const startedAt = plannedToInstant(input.date, input.startMinute, ctx.tz);
  const durationSec = input.durationMin === null ? null : input.durationMin * 60;
  const endedAt = durationSec === null ? null : new Date(startedAt.getTime() + durationSec * 1000);
  if ((endedAt ?? startedAt) > now) throw new InvalidInputError("Choose a workout that has already finished.");
  await requireExercises(ctx, input.exercises.map((exercise) => exercise.exerciseId));
  return db.$transaction(async (tx) => {
    const inserted = await tx.trainingSession.createMany({
      data: [{
        id: input.id, userId: ctx.userId, kind: input.kind, status: "completed",
        localDate: toDbDate(input.date), startedAt, endedAt, durationSec, rpe: input.rpe,
        distanceM: input.kind === "run" ? input.distanceM : null,
        notes: input.notes || null, prescription: { workoutTitle: input.name },
      }],
      skipDuplicates: true,
    });
    if (inserted.count) {
      await writeWorkoutSets(tx, ctx.userId, input.id, endedAt ?? startedAt, input.exercises.map(({ exerciseId, sets, restSec, ...values }) => ({
        exerciseId, restSec, sets: Array.from({ length: sets }, () => values),
      })));
      await materialisePRs(tx, ctx.userId, input.id, endedAt ?? startedAt);
    }
    const row = await tx.trainingSession.findFirst({
      where: { id: input.id, userId: ctx.userId, status: "completed", deletedAt: null },
      select: { id: true, version: true, prescription: true },
    });
    if (!row || workoutTitle(row.prescription) !== input.name) throw new NotFoundError("Training session");
    return { id: row.id, version: row.version, name: input.name };
  });
}

export async function listWorkoutsForDay(ctx: Ctx, date: string) {
  const rows = await db.trainingSession.findMany({
    where: {
      userId: ctx.userId, localDate: toDbDate(date), status: "completed", deletedAt: null,
      plannedActivities: { none: { deletedAt: null } },
    },
    orderBy: { startedAt: "asc" },
    select: {
      id: true, kind: true, startedAt: true, endedAt: true, durationSec: true, prescription: true,
      sessionTemplate: { select: { name: true } },
    },
  });
  return rows.map(({ prescription, sessionTemplate, ...session }) => ({
    ...session, name: workoutTitle(prescription) ?? sessionTemplate?.name ?? null,
  }));
}

/** Completes the session: records the outcome and PRs, then completes the linked activity. */
// Only internal callers can provide sensor data and append sets in the finish transaction.
export async function finishSession(ctx: Ctx, rawInput: FinishSessionInput, relay?: {
  watch: import("@/modules/wear/recording").Recording;
  avgHr: number | null;
  maxHr: number | null;
  apply(tx: Tx): Promise<void>;
}): Promise<SessionSummary> {
  const input = finishSessionSchema.parse(rawInput);
  const s = await db.trainingSession.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
  if (!s) throw new NotFoundError("TrainingSession");
  if (s.status === "completed") return getSessionSummary(ctx, s.id); // idempotent retry
  if (s.version !== input.baseVersion) throw new ConflictError("TrainingSession", s.id, s.version);

  const now = resolveAt(input.at);
  const state = stateOf(s);
  const patch = transitionSession("finish", state, now);
  const ended = { ...state, ...patch };
  const flow = readFlow(s.prescription);
  const elapsedSec = activeSeconds(ended, now);
  const activeSec = flow && input.flowActiveSec != null ? Math.min(input.flowActiveSec, elapsedSec) : elapsedSec;
  const flowResults = input.flowResults ?? [];
  const seen = new Set<string>();
  for (const result of flowResults) {
    const step = flow?.steps[result.stepIndex];
    const key = `${result.stepIndex}:${result.setIndex}`;
    if (!step || result.setIndex >= step.sets || seen.has(key)) throw new InvalidInputError("Invalid workout step result.");
    seen.add(key);
  }
  const run = s.kind === "run" ? input.run : undefined;

  await db.$transaction(
    async (tx) => {
      if (relay) await relay.apply(tx);
      const res = await tx.trainingSession.updateMany({
        where: { id: s.id, userId: ctx.userId, version: input.baseVersion, status: "in_progress" },
        data: {
          status: "completed",
          endedAt: patch.endedAt ?? now,
          pausedMs: patch.pausedMs ?? s.pausedMs,
          prescription: relay ? json({ ...publicPrescription(s.prescription), ...(flow ? {flowResults} : {}), watch: relay.watch }) : flow
            ? json({ ...publicPrescription(s.prescription), flowResults })
            : withPaused(s.prescription, null),
          rpe: input.rpe ?? null,
          notes: input.notes || null,
          discomfortNote: (run?.discomfortNote || input.discomfortNote || null) ?? null,
          version: { increment: 1 },
          ...(s.kind === "run"
            ? {
                runEnvironment: run?.environment ?? null,
                runType: run?.runType ?? s.runType,
                distanceM: run?.distanceM ?? null,
                durationSec: run?.durationSec ?? activeSec,
                avgHr: run?.avgHr ?? null,
                maxHr: run?.maxHr ?? null,
                surface: run?.surface || null,
              }
            : { durationSec: activeSec }),
          ...(relay ? { avgHr: relay.avgHr, maxHr: relay.maxHr, distanceM: relay.watch.meters } : {}),
        },
      });
      if (res.count === 0) throw new ConflictError("TrainingSession", s.id, input.baseVersion + 1);
      if (input.intervals) {
        await tx.runInterval.deleteMany({ where: { userId: ctx.userId, sessionId: s.id } });
        if (input.intervals.length) {
          await tx.runInterval.createMany({
            data: input.intervals.map((iv, order) => ({
              id: uuidv7(), userId: ctx.userId, sessionId: s.id, order, type: iv.type, plannedSec: iv.plannedSec,
              actualSec: iv.actualSec ?? null, distanceM: iv.distanceM ?? null, avgHr: iv.avgHr ?? null,
            })),
          });
        }
      }
      if (flow) {
        await writeWorkoutSets(tx, ctx.userId, s.id, patch.endedAt ?? now, flow.steps.flatMap((step, stepIndex) => {
          const sets = flowResults.filter((result) => result.stepIndex === stepIndex)
            .map(({ reps, weightKg, durationSec }) => ({ reps, weightKg, durationSec }));
          return step.exerciseId && sets.length ? [{ exerciseId: step.exerciseId, sets }] : [];
        }));
      }
      await materialisePRs(tx, ctx.userId, s.id, patch.endedAt ?? now);
    },
    { timeout: 20_000, maxWait: 10_000 },
  );

  const synced = await syncActivity(ctx, s.id, (a) => {
    if (a.status === "in_progress" || a.status === "paused") return completeActivity(ctx, { id: a.id, baseVersion: a.version, at: input.at });
    if (a.status === "upcoming") return completeNow(ctx, { id: a.id, baseVersion: a.version, at: input.at, durationMin: Math.max(1, Math.round(activeSec / 60)) });
    return null;
  });
  const linked = await linkedActivity(ctx.userId, s.id);
  const summary = await getSessionSummary(ctx, s.id);
  return { ...summary, activitySynced: linked == null || synced || linked.status === "completed" };
}

export async function getSessionSummary(ctx: Ctx, rawId: string): Promise<SessionSummary> {
  const { id } = sessionIdSchema.parse({ id: rawId });
  const s = await db.trainingSession.findFirst({
    where: { id, userId: ctx.userId, deletedAt: null },
    include: {
      sessionTemplate: { select: { name: true } },
      exercises: { where: { deletedAt: null }, include: { sets: { where: { deletedAt: null } } } },
      personalRecords: { include: { exercise: { select: { name: true } } } },
    },
  });
  if (!s) throw new NotFoundError("TrainingSession");
  const working = s.exercises.flatMap((e) => e.sets.filter((x) => x.kind !== "warmup"));
  const priorIds = s.personalRecords.length
    ? await db.sessionExercise.findMany({
        where: {
          userId: ctx.userId,
          exerciseId: { in: s.personalRecords.map((r) => r.exerciseId) },
          deletedAt: null,
          session: { userId: ctx.userId, deletedAt: null, status: "completed", startedAt: { lt: s.startedAt }, id: { not: s.id } },
        },
        select: { exerciseId: true },
        distinct: ["exerciseId"],
      })
    : [];
  const hasHistory = new Set(priorIds.map((r) => r.exerciseId));
  const duration = s.durationSec ?? activeSeconds({ startedAt: s.startedAt, endedAt: s.endedAt, pausedMs: s.pausedMs, pausedAt: null }, new Date());
  const linked = await linkedActivity(ctx.userId, s.id);
  return {
    sessionId: s.id,
    kind: s.kind,
    templateName: workoutTitle(s.prescription) ?? s.sessionTemplate?.name ?? null,
    localDate: fromDbDate(s.localDate),
    durationSec: duration,
    volumeKg: sessionVolume(working),
    setCount: working.length,
    exerciseCount: s.exercises.filter((e) => e.sets.length > 0).length,
    rpe: s.rpe,
    prs: s.personalRecords
      .filter((r) => hasHistory.has(r.exerciseId))
      .map((r) => ({ exerciseId: r.exerciseId, exerciseName: r.exercise.name, type: r.type, qualifier: r.qualifier, value: r.value, unit: r.unit })),
    run:
      s.kind === "run"
        ? { distanceM: s.distanceM, durationSec: s.durationSec, pace: pace(s.distanceM, s.durationSec), avgHr: s.avgHr, maxHr: s.maxHr, environment: s.runEnvironment, surface: s.surface }
        : null,
    activitySynced: linked == null || linked.status === "completed",
  };
}

// ── History and records ─────────────────────────────────────────────────────

export type HistoryItem = {
  id: string;
  kind: string;
  status: string;
  localDate: string;
  startedAt: string;
  templateName: string | null;
  durationSec: number | null;
  volumeKg: number | null;
  setCount: number;
  distanceM: number | null;
  rpe: number | null;
};

export async function listHistory(ctx: Ctx, rawInput: ListHistoryInput = {}): Promise<{ items: HistoryItem[]; nextCursor: string | null }> {
  const input = listHistorySchema.parse(rawInput);
  const cursor = input.cursor ? new Date(input.cursor) : null;
  if (cursor && Number.isNaN(cursor.getTime())) throw new InvalidInputError("Invalid cursor.");
  const rows = await db.trainingSession.findMany({
    where: {
      userId: ctx.userId,
      deletedAt: null,
      status: "completed",
      ...(input.kind ? { kind: input.kind } : {}),
      ...(cursor ? { startedAt: { lt: cursor } } : {}),
    },
    orderBy: { startedAt: "desc" },
    take: input.limit + 1,
    include: {
      sessionTemplate: { select: { name: true } },
      exercises: { where: { deletedAt: null }, select: { sets: { where: { deletedAt: null, kind: { not: "warmup" } }, select: { reps: true, weightKg: true } } } },
    },
  });
  const page = rows.slice(0, input.limit);
  const items = page.map((s): HistoryItem => {
    const sets = s.exercises.flatMap((e) => e.sets);
    return {
      id: s.id,
      kind: s.kind,
      status: s.status,
      localDate: fromDbDate(s.localDate),
      startedAt: s.startedAt.toISOString(),
      templateName: workoutTitle(s.prescription) ?? s.sessionTemplate?.name ?? null,
      durationSec: s.durationSec,
      volumeKg: sessionVolume(sets),
      setCount: sets.length,
      distanceM: s.distanceM,
      rpe: s.rpe,
    };
  });
  const last = page[page.length - 1];
  return { items, nextCursor: rows.length > input.limit && last ? last.startedAt.toISOString() : null };
}

export type PersonalRecordView = { id: string; exerciseId: string; exerciseName: string; type: string; qualifier: string; value: number; unit: string; achievedAt: string; sessionId: string | null };

export async function listPersonalRecords(ctx: Ctx, rawInput: { exerciseId?: string } = {}): Promise<PersonalRecordView[]> {
  const { exerciseId } = listPersonalRecordsSchema.parse(rawInput);
  const rows = await db.personalRecord.findMany({
    where: { userId: ctx.userId, ...(exerciseId ? { exerciseId } : {}) },
    include: { exercise: { select: { name: true } } },
    orderBy: [{ achievedAt: "desc" }],
  });
  return rows.map((r) => ({ id: r.id, exerciseId: r.exerciseId, exerciseName: r.exercise.name, type: r.type, qualifier: r.qualifier, value: r.value, unit: r.unit, achievedAt: r.achievedAt.toISOString(), sessionId: r.sessionId }));
}

/** The user's own in-progress session, if any (for "Resume"). */
export async function getActiveSession(ctx: Ctx): Promise<SessionRef | null> {
  const s = await db.trainingSession.findFirst({
    where: { userId: ctx.userId, deletedAt: null, status: "in_progress" },
    orderBy: { startedAt: "desc" },
    select: { id: true, kind: true, status: true },
  });
  return s ? { ...s, created: false } : null;
}

