import { readRecording, summarizeRecording } from "@/modules/wear/recording";
import type { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError } from "@/lib/errors";
import { addDays, fromDbDate, localDateSchema, toDbDate, weekdayOf } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import {
  coachProfileSchema, coachProgrammeSchema, estimateFlowMinutes, flowSchema, flowResultSchema, readFlow, workoutTitle,
  type CoachProfile, type CoachProgramme, type WorkoutFlow,
} from "../domain/flow";

export async function getCoachProfile(ctx: Ctx): Promise<Partial<CoachProfile>> {
  const [profile, weight] = await Promise.all([
    db.userProfile.findUniqueOrThrow({
      where: { id: ctx.userId },
      select: { lifestyle: true, heightCm: true, goals: true, exerciseConsiderations: true },
    }),
    db.healthMetric.findFirst({
      where: { userId: ctx.userId, type: "weight", deletedAt: null },
      orderBy: { measuredAt: "desc" },
      select: { value: true },
    }),
  ]);
  const lifestyle = profile.lifestyle as Record<string, unknown> | null;
  const saved = coachProfileSchema.safeParse(lifestyle?.trainingCoach);
  const baseline = (key: string) => typeof lifestyle?.[key] === "number" ? lifestyle[key] : null;
  const availability = typeof lifestyle?.trainingAvailability === "string" ? lifestyle.trainingAvailability : [
    typeof lifestyle?.preferredWorkoutTime === "string" ? lifestyle.preferredWorkoutTime : "",
    typeof lifestyle?.maxTrainingMin === "number" ? `Up to ${lifestyle.maxTrainingMin} minutes per session` : "",
  ].filter(Boolean).join(". ");
  return {
    goal: profile.goals.join(", ").slice(0, 500),
    considerations: (profile.exerciseConsiderations ?? "").slice(0, 500),
    availability: availability.slice(0, 500),
    equipment: typeof lifestyle?.trainingEquipment === "string" ? lifestyle.trainingEquipment : "",
    pushups: baseline("pushups"),
    pullups: baseline("pullups"),
    easyCardioMin: baseline("easyCardioMin"),
    ...saved.data,
    heightCm: saved.data?.heightCm ?? profile.heightCm ?? null,
    weightKg: saved.data?.weightKg ?? weight?.value ?? null,
  };
}

export async function getCoachContext(ctx: Ctx) {
  const today = todayIn(ctx.tz);
  const [training, pain, assessment] = await Promise.all([
    db.trainingSession.findMany({
      where: { userId: ctx.userId, status: "completed", deletedAt: null, localDate: { gte: toDbDate(addDays(today, -27)), lte: toDbDate(today) } },
      orderBy: { startedAt: "desc" },
      take: 16,
      select: {
        localDate: true, kind: true, notes: true, rpe: true, durationSec: true, distanceM: true, prescription: true,
        sessionTemplate: { select: { name: true } },
        exercises: { where: { deletedAt: null }, take: 12, orderBy: { order: "asc" }, select: {
          exercise: { select: { name: true } },
          sets: { where: { deletedAt: null }, take: 6, orderBy: { setIndex: "asc" }, select: {
            reps: true, durationSec: true, weightKg: true, rpe: true,
          } },
        } },
      },
    }),
    db.painLog.findMany({
      where: { userId: ctx.userId, deletedAt: null, localDate: { gte: toDbDate(addDays(today, -13)), lte: toDbDate(today) } },
      orderBy: { localDate: "desc" }, take: 8, select: { localDate: true, bodyArea: true, intensity: true, notes: true },
    }),
    db.fitnessAssessment.findFirst({
      where: { userId: ctx.userId, deletedAt: null }, orderBy: { localDate: "desc" },
      select: { localDate: true, results: { select: { test: true, value: true, unit: true } } },
    }),
  ]);
  return {
    recentPain: pain,
    assessment,
    recentTraining: training.map(({ localDate, prescription, sessionTemplate, ...session }) => {
      const watch = readRecording(prescription);
      const flow = readFlow(prescription);
      const storedResults = prescription && typeof prescription === "object" && "flowResults" in prescription ? prescription.flowResults : null;
      const results = flowResultSchema.array().safeParse(storedResults).data ?? [];
      return {
        ...session,
        ...(watch ? { watch: summarizeRecording(watch),
          watchOnlySets: watch.segments.filter(s => !s.rest && !s.skipped && !s.exerciseId) } : {}),
        name: workoutTitle(prescription) ?? sessionTemplate?.name ?? null,
        localDate: fromDbDate(localDate),
        otherActivities: results.flatMap(({ stepIndex, reps, durationSec }) => {
          const step = flow?.steps[stepIndex];
          return step && !step.exerciseId ? [{ name: step.name, reps, durationSec }] : [];
        }),
      };
    }),
  };
}

export async function saveCoachProfile(ctx: Ctx, raw: unknown, client: Prisma.TransactionClient = db) {
  const input = coachProfileSchema.parse(raw);
  // Patch only the training key so the existing onboarding preferences stay intact.
  await client.$executeRaw`UPDATE "user_profile"
    SET "lifestyle" = jsonb_set(COALESCE("lifestyle", '{}'::jsonb), '{trainingCoach}', ${JSON.stringify(input)}::jsonb, true),
        "version" = "version" + 1, "updated_at" = CURRENT_TIMESTAMP
    WHERE "id" = ${ctx.userId}::uuid`;
  return input;
}

export async function resolveFlowExercises(ctx: Ctx, flows: WorkoutFlow[], client: Prisma.TransactionClient = db): Promise<WorkoutFlow[]> {
  const steps = flows.flatMap((flow) => flow.steps);
  const ids = [...new Set(steps.flatMap((step) => step.exerciseId ? [step.exerciseId] : []))];
  const names = [...new Set(steps.filter((step) => !step.exerciseId).map((step) => step.name))];
  const rows = await client.exercise.findMany({
    where: { deletedAt: null, AND: [
      { OR: [{ userId: null }, { userId: ctx.userId }] },
      { OR: [{ id: { in: ids } }, ...names.map((name) => ({ name: { equals: name, mode: "insensitive" as const } }))] },
    ] },
    select: { id: true, name: true, slug: true },
    orderBy: [{ userId: "asc" }, { slug: "asc" }],
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byName = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    const key = row.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, row);
  }
  return flows.map((flow) => ({
    ...flow,
    steps: flow.steps.map((step) => {
      const entry = step.exerciseId ? byId.get(step.exerciseId) : byName.get(step.name.toLowerCase());
      if (step.exerciseId && !entry) throw new InvalidInputError("An exercise in this workout is unavailable. Pick it again.");
      return entry ? { ...step, exerciseId: entry.id, name: entry.name } : step;
    }),
  }));
}

function templateData(userId: string, flow: WorkoutFlow, planId: string | null, startMinute: number | null): Prisma.SessionTemplateCreateManyInput {
  return {
    id: uuidv7(), userId, planId, name: flow.name, kind: flow.kind,
    targetDurationMin: estimateFlowMinutes(flow),
    prescription: { flow, startMinute },
  };
}

export async function saveWorkoutFlow(ctx: Ctx, raw: unknown, client: Prisma.TransactionClient = db) {
  const [flow] = await resolveFlowExercises(ctx, [flowSchema.parse(raw)], client);
  const row = await client.sessionTemplate.create({ data: templateData(ctx.userId, flow, null, null), select: { id: true, name: true, kind: true } });
  return row;
}

export async function listWorkoutFlows(ctx: Ctx) {
  const rows = await db.sessionTemplate.findMany({
    where: { userId: ctx.userId, planId: null, deletedAt: null, prescription: { path: ["flow", "name"], string_contains: "" } },
    orderBy: { createdAt: "desc" }, take: 30,
    select: { id: true, prescription: true },
  });
  return rows.flatMap((row) => {
    const flow = readFlow(row.prescription);
    return flow ? [{ id: row.id, flow }] : [];
  });
}

export async function saveCoachProgramme(ctx: Ctx, raw: unknown) {
  const { startDate, activePlanId, programme, profile } = z.object({
    startDate: localDateSchema,
    activePlanId: z.uuid().nullable(),
    programme: coachProgrammeSchema,
    profile: coachProfileSchema.optional(),
  }).parse(raw);
  if (startDate < todayIn(ctx.tz)) throw new InvalidInputError("Choose today or a future date.");
  const resolved = await resolveFlowExercises(ctx, programme.days.map((day) => day.flow));
  return db.$transaction(async (tx) => {
    const { userId } = ctx;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${userId}:training_plan`}))`;
    const current = await tx.trainingPlan.findFirst({ where: { userId, status: "active", deletedAt: null }, select: { id: true } });
    if ((current?.id ?? null) !== activePlanId) throw new ConflictError("Training programme", current?.id ?? activePlanId ?? "", 1);
    if (current) await tx.trainingPlan.update({
      where: { id: current.id }, data: { status: "archived", version: { increment: 1 } },
    });

    const planId = uuidv7();
    const weekId = uuidv7();
    await tx.trainingPlan.create({ data: {
      id: planId, userId, startDate: toDbDate(startDate), weeks: 1, status: "active",
      name: programme.name, notes: programme.rationale,
    } });
    await tx.trainingWeek.create({ data: { id: weekId, userId, planId, weekNumber: 1, notes: programme.rationale } });
    const templates = programme.days.map((day, index) => templateData(userId, resolved[index], planId, day.startMinute));
    await tx.sessionTemplate.createMany({ data: templates });
    await tx.trainingWeekSession.createMany({ data: programme.days.map((day, index) => ({
      id: uuidv7(), userId, weekId, sessionTemplateId: templates[index].id,
      dayOfWeek: weekdayOf(addDays(startDate, day.dayOffset)),
    })) });
    if (profile) await saveCoachProfile(ctx, profile, tx);
    return { id: planId, name: programme.name };
  });
}

export async function matchProgrammeExercises(ctx: Ctx, programme: CoachProgramme): Promise<CoachProgramme> {
  const flows = await resolveFlowExercises(ctx, programme.days.map((day) => day.flow));
  return { ...programme, days: programme.days.map((day, i) => ({ ...day, flow: flows[i] })) };
}
