import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import type { Ctx } from "@/lib/context";
import { finishSession, getSession } from "@/modules/training/application/sessions";
import { offerSchema, pulseHandoff } from "./pulse-handoff";
import { gymSchema } from "./model";
import { project } from "./store";
import { recordingSchema, summarizeRecording } from "@/modules/wear/recording";
import { advanceHandoff, buildHandoff, combineWorkout, watchEvent, type Handoff } from "./handoff";

type Tx = Prisma.TransactionClient;
const object = (v: unknown) => v as Prisma.InputJsonObject;
async function lock(tx: Tx, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"gym:" + userId},0))`;
}
export async function readHandoff({ userId }: Ctx, tx: Tx = db) {
  const [row] = await tx.$queryRaw<
    { live: Handoff | null }[]
  >`SELECT plan->'live' as live FROM gym_document WHERE user_id=${userId}::uuid`;
  return row?.live ?? null;
}
async function writeLive(tx: Tx, userId: string, live: Handoff) {
  await tx.$executeRaw`UPDATE gym_document SET plan=jsonb_set(plan,'{live}',${JSON.stringify(live)}::jsonb) WHERE user_id=${userId}::uuid`;
}
export function phoneStatus(live: Handoff | null) {
  if (!live) return { status: "none" as const };
  const { transfer, workoutId, title, status, updated, event, done } = live;
  return {
    transfer,
    workoutId,
    title,
    status,
    updated,
    event,
    done,
    remaining: live.items.length,
    pulse: !!live.pulse,
  };
}
export const phoneRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("offer"), workoutId: z.string().max(200), rev: z.int() }),
  z.object({ action: z.literal("cancel"), transfer: z.uuid() }),
]);
export async function phoneHandoff(ctx: Ctx, body: unknown) {
  const req = phoneRequest.parse(body);
  const { userId } = ctx;
  return db.$transaction(async (tx) => {
    await lock(tx, userId);
    const old = await readHandoff(ctx, tx);
    if (req.action === "cancel") {
      if (!old || old.transfer !== req.transfer || old.status === "finished")
        throw new InvalidInputError("Check the latest workout status.");
      const live: Handoff = { ...old, status: "cancelled", updated: Date.now() };
      await writeLive(tx, userId, live);
      return phoneStatus(live);
    }
    if (old && ["waiting", "running"].includes(old.status)) {
      if (old.pulse) throw new InvalidInputError("Finish or cancel the active Pulse session handoff first.");
      return phoneStatus(old);
    }
    const row = await tx.gymDocument.findUnique({ where: { userId }, select: { revision: true, document: true } });
    if (!row || row.revision !== req.rev) throw new InvalidInputError("Workout changed. Sync and try again.");
    const raw = row.document as { state: { active: unknown } };
    const handoff = buildHandoff(gymSchema.parse(raw), raw.state.active, randomUUID(), Date.now());
    if (handoff.workoutId !== req.workoutId) throw new InvalidInputError("Sync the current workout first.");
    const live: Handoff = { ...handoff, status: "waiting", updated: Date.now() };
    await writeLive(tx, userId, live);
    return phoneStatus(live);
  });
}
export async function watchHandoff(ctx: Ctx, raw: unknown) {
  const event = watchEvent.parse(raw);
  return db.$transaction(async (tx) => {
    await lock(tx, ctx.userId);
    const live = await readHandoff(ctx, tx);
    if (!live) throw new InvalidInputError("No handoff.");
    const next = advanceHandoff(live, event, Date.now());
    if (live !== next) await writeLive(tx, ctx.userId, next);
    return { id: event.id };
  });
}

export async function finishHandoff(ctx: Ctx, body: unknown) {
  const { userId } = ctx;
  const watch = recordingSchema.parse(body);
  const { transfer } = z.object({ transfer: z.uuid() }).parse(body);
  if (watch.end > Date.now() + 120000) throw new InvalidInputError("Check watch time.");
  const existing = await readHandoff(ctx);
  if (existing?.transfer === transfer && existing.pulse && existing.status === "running") {
    const live = existing,
      pulse = existing.pulse;
    const sets = watch.segments.filter((s) => !s.rest);
    if (
      watch.id !== live.event?.id ||
      watch.kind !== live.workout.kind ||
      sets.length !== live.items.length ||
      watch.start < live.start - 120000 ||
      watch.end < live.start ||
      watch.end - live.start > 86400000 ||
      sets.some((set, i) => set.name !== live.items[i].name)
    )
      throw new InvalidInputError("Session changed.");
    const results = [...pulse.results];
    const { avgHr, maxHr, workSec, restSec } = summarizeRecording(watch);
    for (const [i, set] of sets.entries()) {
      const item = live.items[i];
      if (pulse.flow && !set.skipped)
        results.push({
          stepIndex: item.i,
          setIndex: item.j,
          durationSec: item.seconds ? Math.min(10800, (item.priorSec ?? 0) + set.seconds) : null,
          reps: item.reps ? (set.reps ?? item.reps) : null,
          weightKg: set.kg ?? null,
        });
    }
    await finishSession(
      ctx,
      {
        id: live.workoutId,
        baseVersion: pulse.version,
        at: new Date(watch.end).toISOString(),
        flowResults: pulse.flow ? results : undefined,
        flowActiveSec: Math.min(86400, Math.round(pulse.totalMs / 1000) + workSec + restSec),
      },
      {
        watch,
        avgHr,
        maxHr,
        apply: async (tx) => {
          await lock(tx, userId);
          const current = await readHandoff(ctx, tx);
          if (current?.transfer !== transfer || current.status !== "running")
            throw new InvalidInputError("Handoff closed.");
          for (const [i, set] of sets.entries()) {
            const item = live.items[i];
            if (!item.sessionExerciseId || set.skipped) continue;
            const se = await tx.sessionExercise.findFirst({
              where: {
                id: item.sessionExerciseId,
                userId,
                sessionId: live.workoutId,
                exerciseId: item.exerciseId!,
                deletedAt: null,
              },
              select: { id: true },
            });
            if (!se) throw new InvalidInputError("Exercise changed.");
            await tx.exerciseSet.create({
              data: {
                id: randomUUID(),
                userId,
                sessionExerciseId: se.id,
                setIndex: item.j,
                kind: "working",
                weightKg: set.kg,
                reps: item.reps ? (set.reps ?? item.reps) : null,
                durationSec: item.seconds ? set.seconds : null,
                completedAt: new Date(watch.end),
              },
            });
          }
          await writeLive(tx, userId, { ...current, status: "finished", updated: Date.now() });
        },
      },
    );
    return { id: watch.id, created: true };
  }
  return db.$transaction(
    async (tx) => {
      await lock(tx, userId);
      const saved = await tx.trainingSession.findFirst({
        where: { userId, prescription: { path: ["watch", "id"], equals: watch.id } },
        select: { id: true },
      });
      if (saved) return { id: watch.id, created: false };
      const row = await tx.gymDocument.findUniqueOrThrow({ where: { userId } });
      const live = (row.plan as unknown as { live?: Handoff }).live;
      if (!live || live.pulse || live.transfer !== transfer) throw new InvalidInputError("Handoff closed.");
      const doc = row.document as unknown as {
        state: { active: unknown; workouts: unknown[]; unit: string; _ts: number };
        links: Parameters<typeof project>[3];
      };
      const state = doc.state;
      const w = combineWorkout(state.active, live, watch, state.unit === "lb");
      state.active = null;
      state.workouts.push(w);
      state._ts = Math.max(Date.now(), (Number(state._ts) || 0) + 1);
      doc.links = await project(tx, ctx, gymSchema.parse(doc), doc.links);
      const sessionId = doc.links.find((l) => l.externalId === w.id)?.id;
      if (!sessionId) throw new InvalidInputError("Invalid session.");
      const rowSession = await tx.trainingSession.findUniqueOrThrow({
        where: { id: sessionId, userId },
        select: { prescription: true },
      });
      const { avgHr, maxHr } = summarizeRecording(watch);
      await tx.trainingSession.update({
        where: { id: sessionId, userId },
        data: { avgHr, maxHr, distanceM: watch.meters, prescription: { ...object(rowSession.prescription), watch } },
      });
      const plan = row.plan as unknown as { schedule?: Record<string, string[]>; live: Handoff };
      if (plan.schedule?.[w.d]) plan.schedule[w.d] = plan.schedule[w.d].filter((id) => !w.routineIds?.includes(id));
      plan.live = { ...live, status: "finished", updated: Date.now() };
      await tx.gymDocument.update({
        where: { userId },
        data: { document: object(doc), plan: object(plan), revision: { increment: 1 } },
        select: { revision: true },
      });
      return { id: watch.id, created: true };
    },
    { timeout: 20000 },
  );
}

export async function offerPulse(ctx: Ctx, raw: unknown) {
  const req = offerSchema.parse(raw);
  const session = await getSession(ctx, req.id);
  const live = pulseHandoff(session, req);
  const { userId } = ctx;
  return db.$transaction(async (tx) => {
    await lock(tx, userId);
    const old = await readHandoff(ctx, tx);
    if (old && ["waiting", "running"].includes(old.status)) {
      if (old.pulse && old.workoutId === req.id) return phoneStatus(old);
      throw new InvalidInputError("Finish or cancel the other watch handoff first.");
    }
    // A Pulse user may not have opened Gym yet. Revision zero represents an empty document.
    await tx.gymDocument.createMany({
      data: [
        {
          userId,
          document: { state: null, links: [], labels: {} },
          plan: { labels: {}, state: { routines: [], workouts: [] } },
        },
      ],
      skipDuplicates: true,
    });
    await writeLive(tx, userId, live);
    return phoneStatus(live);
  });
}
