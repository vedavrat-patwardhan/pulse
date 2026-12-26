import "server-only";
import { readRecording } from "@/modules/wear/recording";
import { workoutTitle } from "@/modules/training/domain/flow";
import { createHash } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { fromDbDate } from "@/lib/local-date";
import { cache } from "react";
import { gymPlans, completedWorkouts, gymSchema, watchRoutines, type GymInput } from "./model";

type Link = { externalId: string; id: string; digest: string };
type Document = { state: GymInput["state"]; labels: GymInput["labels"]; links: Link[] };
type Stored = { document: Prisma.JsonValue; revision: number } | null;

function response(row: Stored) {
  const state = row ? (row.document as Document).state : null;
  return { state, rev: row?.revision ?? 0, wid: state?._wid ?? null };
}

export async function readGym({ userId }: Ctx) {
  return response(await db.gymDocument.findUnique({ where: { userId }, select: { revision: true, document: true } }));
}

// Session ids come exclusively from server-owned links. No client UUID can address a Pulse session.
export async function project(tx: Prisma.TransactionClient, ctx: Ctx, data: GymInput, previous: Link[]) {
  const userId = ctx.userId;
  const old = new Map(previous.map((l) => [l.externalId, l]));
  const links: Link[] = [];
  const changed = [];
  for (const w of completedWorkouts(data, ctx.tz)) {
    if (w.externalId.startsWith("pulse:")) continue;
    const existing = old.get(w.externalId);
    old.delete(w.externalId);
    const id = existing?.id ?? uuidv7();
    const digest = createHash("sha256").update(JSON.stringify(w)).digest("hex");
    links.push({ externalId: w.externalId, id, digest });
    if (digest !== existing?.digest) changed.push({ ...w, id, existing: !!existing });
  }
  if (old.size) {
    const ids = [...old.values()].map((l) => l.id);
    await tx.trainingSession.updateMany({ where: { userId, id: { in: ids } }, data: { deletedAt: new Date() } });
  }
  if (!changed.length) return links;
  const names = [...new Set(changed.flatMap((w) => w.entries.map((e) => e.name)))];
  const found = await tx.exercise.findMany({
    where: { deletedAt: null, OR: [{ userId }, { userId: null }], name: { in: names, mode: "insensitive" } },
    select: { id: true, name: true },
  });
  const exercises = new Map(found.map((e) => [e.name.toLowerCase(), e.id]));
  const missing = [];
  for (const name of names) {
    if (exercises.has(name.toLowerCase())) continue;
    const id = uuidv7();
    missing.push({
      id,
      name,
      userId,
      kind: "strength" as const,
      loadType: "weight" as const,
      primaryMuscles: [],
      secondaryMuscles: [],
    });
    exercises.set(name.toLowerCase(), id);
  }
  if (missing.length) await tx.exercise.createMany({ data: missing });
  const sessions = [],
    entries = [],
    sets = [];
  for (const w of changed) {
    const { localDate, startedAt, endedAt, durationSec, notes, prescription, id } = w;
    const fields = { localDate, startedAt, endedAt, durationSec, notes, prescription };
    if (w.existing) {
      const previousSession = await tx.trainingSession.findUniqueOrThrow({
        where: { id, userId },
        select: { prescription: true },
      });
      const watch = readRecording(previousSession.prescription);
      await tx.trainingSession.update({
        where: { id, userId },
        data: { ...fields, ...(watch ? { prescription: { ...prescription, watch } } : {}), version: { increment: 1 } },
      });
      await tx.sessionExercise.deleteMany({ where: { userId, sessionId: id } });
    } else {
      sessions.push({ id, userId, ...fields, kind: "gym" as const, status: "completed" as const });
    }
    for (const [order, e] of w.entries.entries()) {
      const sessionExerciseId = uuidv7();
      entries.push({
        id: sessionExerciseId,
        sessionId: id,
        userId,
        order,
        notes: e.notes,
        exerciseId: exercises.get(e.name.toLowerCase())!,
      });
      sets.push(
        ...e.sets.map((s, setIndex) => ({
          ...s,
          userId,
          id: uuidv7(),
          sessionExerciseId,
          setIndex,
          completedAt: endedAt ?? startedAt,
        })),
      );
    }
  }
  if (sessions.length) await tx.trainingSession.createMany({ data: sessions });
  if (entries.length) await tx.sessionExercise.createMany({ data: entries });
  if (sets.length) await tx.exerciseSet.createMany({ data: sets });
  return links;
}

export async function saveGym(ctx: Ctx, raw: unknown) {
  const result = gymSchema.safeParse(raw);
  if (!result.success) return { status: 400, body: { error: "Invalid gym document" } };
  const input = result.data;
  const { userId } = ctx;
  return db.$transaction(
    async (tx) => {
      // Serialise the initial insert too. Locks are released on rollback or commit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"gym:" + userId}, 0))`;
      const row = await tx.gymDocument.findUnique({ where: { userId }, select: { revision: true, document: true } });
      const current = response(row);
      if ((input.baseRev ?? 0) !== current.rev || (input.baseWid && input.baseWid !== current.wid)) {
        return { status: 409, body: current };
      }
      const [relay] = await tx.$queryRaw<
        { live: Prisma.JsonObject }[]
      >`SELECT plan->'live' as live FROM gym_document WHERE user_id=${userId}::uuid`;
      const live = relay?.live;
      if (live && !live.pulse && (live.status === "waiting" || live.status === "running"))
        return { status: 423, body: { error: "Workout handed to watch" } };
      const links = await project(tx, ctx, input, row ? (row.document as Document).links : []);
      // Preserve every extension field, while only projecting the validated subset.
      const document = { state: (raw as { state: Prisma.InputJsonObject }).state, labels: input.labels, links };
      const revision = current.rev + 1;
      // Today/Watch do not need to fetch a lifetime of measurements and workout history.
      const { routines, week, dayPlan, dayPlanIds, customEx, restSec } = input.state;
      const plan = {
        ...(live ? { live } : {}),
        labels: input.labels,
        state: { routines, week, dayPlan, dayPlanIds, customEx, restSec, workouts: [] },
        schedule: input.schedule,
      };
      await tx.gymDocument.upsert({
        where: { userId },
        select: { revision: true },
        create: { userId, document, revision, plan },
        update: { document, revision, plan },
      });
      return { status: 200, body: { rev: revision, wid: input.state._wid ?? null } };
    },
    { timeout: 20000 },
  );
}

const readPlan = cache(async (userId: string) => {
  const row = await db.gymDocument.findUnique({ where: { userId }, select: { plan: true } });
  return row ? gymSchema.parse(row.plan) : null;
});

export async function gymForWatch({ userId }: Ctx, date: string) {
  const plan = await readPlan(userId);
  return plan ? watchRoutines(plan, date) : [];
}

export async function scheduledGym({ userId }: Ctx, date: string) {
  const plan = await readPlan(userId);
  return plan ? gymPlans(plan, date).filter((r) => r.scheduled) : [];
}

export async function tempoGymContext({ userId }: Ctx) {
  const sessions = await db.trainingSession.findMany({
    where: {
      userId,
      deletedAt: null,
      kind: "gym",
      status: "completed",
      prescription: { path: ["gymId"], string_contains: "" },
    },
    orderBy: { startedAt: "desc" },
    take: 3,
    select: {
      localDate: true,
      prescription: true,
      durationSec: true,
      exercises: {
        take: 12,
        orderBy: { order: "asc" },
        select: {
          exercise: { select: { name: true } },
          sets: {
            orderBy: { setIndex: "asc" },
            take: 8,
            select: { reps: true, weightKg: true, durationSec: true, rpe: true },
          },
        },
      },
    },
  });
  return sessions.map((s) => ({
    date: fromDbDate(s.localDate),
    title: (s.prescription as { workoutTitle: string }).workoutTitle,
    seconds: s.durationSec,
    exercises: s.exercises.map((e) => [e.exercise.name, e.sets.map((r) => [r.reps, r.weightKg, r.durationSec, r.rpe])]),
  }));
}

// Only explicit imports go from Pulse to Gym. A Pulse-origin copy never echoes back as a new session.
export async function importChoices({ userId }: Ctx) {
  const sessions = await db.trainingSession.findMany({
    where: {
      userId,
      deletedAt: null,
      status: "completed",
      kind: "gym",
      OR: [{ prescription: { equals: Prisma.AnyNull } }, { prescription: { path: ["gymId"], equals: Prisma.AnyNull } }],
    },
    orderBy: { startedAt: "desc" },
    take: 40,
    select: {
      id: true,
      localDate: true,
      startedAt: true,
      endedAt: true,
      prescription: true,
      sessionTemplate: { select: { name: true } },
      exercises: {
        where: { deletedAt: null },
        orderBy: { order: "asc" },
        select: {
          exercise: { select: { name: true } },
          sets: {
            where: { deletedAt: null },
            orderBy: { setIndex: "asc" },
            select: {
              reps: true,
              weightKg: true,
              durationSec: true,
              rpe: true,
              kind: true,
            },
          },
        },
      },
    },
  });
  return sessions.flatMap((s) => {
    const watch = readRecording(s.prescription);
    const entries = watch
      ? watch.segments
          .filter((e) => !e.rest && !e.skipped)
          .map((e) => ({
            name: e.name,
            sets: [{ r: e.reps ?? null, w: e.kg ?? null, sec: e.reps ? null : e.seconds, done: true }],
          }))
      : s.exercises
          .filter((e) => e.sets.length)
          .map((e) => ({
            name: e.exercise.name,
            sets: e.sets.map((r) => ({
              r: r.reps,
              w: r.weightKg,
              sec: r.durationSec,
              rpe: r.rpe,
              warmup: r.kind === "warmup",
              done: true,
            })),
          }));
    if (!entries.length) return [];
    return [
      {
        id: "pulse:" + s.id,
        d: fromDbDate(s.localDate),
        name: workoutTitle(s.prescription) || s.sessionTemplate?.name || "Gym workout",
        start: s.startedAt.getTime(),
        end: s.endedAt?.getTime(),
        entries,
      },
    ];
  });
}
