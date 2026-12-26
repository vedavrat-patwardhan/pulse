import "server-only";
import { gymForWatch } from "@/modules/gym/store";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { getDay } from "@/modules/day/application/plan";
import { resolveTemplateFor } from "@/modules/training/application/sessions";
import { workoutSlot, isDefaultWorkoutBlock } from "@/components/pulse/today/timeline-workout-model";
import { getPlanForDate, getScheduledSession, listPausedProgrammes } from "@/modules/training/application/programme";
import { formatMinute, todayIn } from "@/lib/time";
import { generateToken, hashToken, tokenPrefix } from "@/modules/api-access/domain/token";
import { countActive, insert } from "@/modules/api-access/infrastructure/token-repository";
import { MAX_ACTIVE_TOKENS } from "@/modules/api-access/schemas";
import { listWorkoutFlows } from "@/modules/training/application/coach";
import { adjustSets } from "@/modules/training/domain/programme";
import { buildTimeline } from "@/modules/training/domain/run";
import { flowSegments, readFlow, type WorkoutFlow } from "@/modules/training/domain/flow";

const PAIR_SCOPE = "wear:pair";
export const WORKOUT_SCOPE = "wear:workout";
export const REMINDER_SCOPE = "wear:reminders";
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PAIR_MS = 10 * 60_000;
const DEVICE_MS = 90 * 86_400_000;

export const pairingSchema = z.object({
  code: z.string().max(28).transform((value) => value.toUpperCase().replace(/[ -]/g, ""))
    .pipe(z.string().regex(/^[0-9A-HJKMNP-TV-Z]{12}$/)),
});
const codeHash = (code: string) => hashToken(`pulse:wear:pair:${code}`);

export async function issuePairingCode(ctx: Ctx, now = new Date()) {
  const code = Array.from(randomBytes(12), (byte) => CODE_ALPHABET[byte & 31]).join("");
  const expiresAt = new Date(now.getTime() + PAIR_MS);
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${ctx.userId}:wear`}))`;
    await tx.apiToken.deleteMany({ where: { userId: ctx.userId, scopes: { has: PAIR_SCOPE } } });
    if ((await countActive(tx, ctx.userId, now)) >= MAX_ACTIVE_TOKENS) {
      throw new InvalidInputError("Revoke an unused device or API token before adding another watch.");
    }
    await insert(tx, {
      userId: ctx.userId, name: "Wear OS pairing code", prefix: "Wear pairing",
      tokenHash: codeHash(code), scopes: [PAIR_SCOPE], expiresAt,
    });
  });
  return { code: `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`, expiresAt: expiresAt.toISOString() };
}

export async function redeemPairingCode(code: string, now = new Date()) {
  return db.$transaction(async (tx) => {
    const pair = await tx.apiToken.findUnique({
      where: { tokenHash: codeHash(code) },
      select: { id: true, userId: true },
    });
    if (!pair) return null;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${pair.userId}:wear`}))`;
    const used = await tx.apiToken.deleteMany({
      where: { id: pair.id, scopes: { has: PAIR_SCOPE }, expiresAt: { gt: now }, revokedAt: null },
    });
    if (!used.count) return null;
    if ((await countActive(tx, pair.userId, now)) >= MAX_ACTIVE_TOKENS) return null;
    const token = generateToken();
    const expiresAt = new Date(now.getTime() + DEVICE_MS);
    const device = await insert(tx, {
      userId: pair.userId, name: "Wear OS watch", prefix: tokenPrefix(token),
      tokenHash: hashToken(token), scopes: [WORKOUT_SCOPE, REMINDER_SCOPE, "wear:record"], expiresAt,
    });
    await writeAudit(tx, {
      userId: pair.userId, entity: "api_token", entityId: device.id, action: "token_create", actor: "user",
      after: { name: device.name, scopes: device.scopes, expiresAt },
    });
    return { token, owner: hashToken("wear:" + pair.userId), expiresAt: expiresAt.toISOString() };
  });
}

export function listWatches(ctx: Ctx) {
  return db.apiToken.findMany({
    where: { userId: ctx.userId, scopes: { has: WORKOUT_SCOPE }, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, expiresAt: true, createdAt: true },
  });
}

export async function verifyOwnWatch(ctx: Ctx, rawId: string) {
  const id = z.uuid().parse(rawId);
  const watch = await db.apiToken.findFirst({ where: { id, userId: ctx.userId, scopes: { has: WORKOUT_SCOPE } }, select: { id: true } });
  if (!watch) throw new NotFoundError("Watch");
  return watch.id;
}

function watchFlow(id: string, flow: WorkoutFlow, caption: string) {
  return {
    id, title: flow.name, caption, kind: flow.kind,
    steps: flowSegments(flow).map(({ type, step, durationSec }) => type === "rest"
      ? { name: "Rest", seconds: durationSec ?? 0, reps: 0, rest: true }
      : { name: step.name, seconds: durationSec ?? 0, reps: step.reps ?? 0, rest: false,
        exerciseId: step.exerciseId, cue: step.notes.slice(0, 120), pacing: step.pacing }),
  };
}

type Scheduled = NonNullable<Awaited<ReturnType<typeof getScheduledSession>>>;

async function watchPlan(ctx: Ctx, plan: Scheduled) {
  const t = plan.template;
  const p = { ...t.prescription, ...plan.prescription };
  const caption = plan.session?.status === "completed" ? "Completed today" : "Today’s programme";
  const flow = readFlow(p);
  if (flow) return watchFlow(t.id, flow, caption);
  const header = { id: t.id, title: t.name, kind: t.kind, caption };
  if (t.kind === "gym") {
    const factor = typeof p.volumeFactor === "number" ? p.volumeFactor : null;
    const steps = t.exercises.flatMap(e => Array.from({ length: adjustSets(e.targetSets, factor) }, () => [
      { name: e.name, exerciseId: e.exerciseId, seconds: e.targetDurationSec ?? 0,
        reps: e.targetDurationSec ? 0 : e.targetRepsMin ?? e.targetRepsMax ?? 1, rest: false,
        cue: [e.targetRepsMax && e.targetRepsMin !== e.targetRepsMax ? `Up to ${e.targetRepsMax} reps` : "", e.notes].filter(Boolean).join(" · ").slice(0, 120) },
      ...(e.restSec ? [{ name: "Rest", seconds: e.restSec, reps: 0, rest: true }] : []),
    ]).flat());
    if (steps.at(-1)?.rest) steps.pop();
    return { ...header, steps };
  }
  const run = z.object({ blocks: z.array(z.object({
    type: z.enum(["warmup", "run", "walk", "cooldown"]), sec: z.int().positive().max(10800),
  })), repeat: z.int().min(1).max(100).optional() }).safeParse(p);
  if (t.kind === "run" && run.success) {
    return { ...header, steps: buildTimeline(run.data).intervals.map(i => ({
      name: i.type[0].toUpperCase() + i.type.slice(1), seconds: i.sec, reps: 0, rest: false,
    })) };
  }
  return { ...header, steps: await guidedSteps(ctx, p.steps) };
}

async function guidedSteps(ctx: Ctx, value: unknown) {
  const guided = z.array(z.object({ exerciseId: z.uuid(), durationSec: z.int().positive().max(10800),
    notes: z.string().optional(), pacing: z.object({ inSec: z.number(), outSec: z.number() }).optional() })).safeParse(value);
  if (!guided.success) return [];
  const names = await db.exercise.findMany({
    where: { id: { in: guided.data.map(s => s.exerciseId) }, OR: [{ userId: null }, { userId: ctx.userId }] },
    select: { id: true, name: true, instructions: true },
  });
  return guided.data.flatMap(s => {
    const exercise = names.find(n => n.id === s.exerciseId);
    return exercise ? [{ name: exercise.name, exerciseId: s.exerciseId, seconds: s.durationSec,
      reps: 0, rest: false, cue: [s.notes, exercise.instructions].filter(Boolean).join(" ").slice(0, 260), pacing: s.pacing }] : [];
  });
}

export async function getWatchWorkouts(ctx: Ctx) {
  const date = todayIn(ctx.tz);
  const plan = getPlanForDate(ctx, date);
  const [scheduled, saved, day, hideLegacy, gym] = await Promise.all([
    getScheduledSession(ctx, date, { plan, includeRunGuard: false }), listWorkoutFlows(ctx), getDay(ctx, date),
    plan.then(async active => !active && (await listPausedProgrammes(ctx)).length > 0),
    gymForWatch(ctx, date),
  ]);
  const today = !day.onVacation && scheduled ? await watchPlan(ctx, scheduled) : null;
  const activities = day.activities.filter(a => !hideLegacy || !isDefaultWorkoutBlock(a));
  const start = scheduled?.prescription?.startMinute ?? scheduled?.template.prescription?.startMinute;
  const slotId = today && workoutSlot(activities, {
    title: today.title, kind: today.kind, startMinute: typeof start === "number" ? start : null,
  });
  const slot = activities.find(a => a.id === slotId);
  const link = (a: typeof activities[number]) => ({ activityId: a.id, activityVersion: a.version });
  const main = today && today.steps.length && today.steps.length <= 119 && slot?.status !== "skipped" && (slot?.status !== "completed" || scheduled?.session)
    ? [{ ...today, ...(slot && slot.status === "upcoming" && slot.category === today.kind ? link(slot) : {}) }] : [];
  const routine = day.onVacation ? [] : await Promise.all(activities.filter(a =>
    a.status === "upcoming" && a.id !== slot?.id && ["breathwork", "mobility", "yoga", "walk", "gym", "run"].includes(a.category)
  ).slice(0, 8).map(async a => {
    const kind = a.category === "walk" ? "mobility" : a.category;
    const guide = ["breathwork", "mobility", "yoga"].includes(a.category)
      ? await resolveTemplateFor(ctx, date, kind, plan) : null;
    const steps = await guidedSteps(ctx, guide?.prescription?.steps);
    return {
      ...link(a), id: a.category === "walk" ? "walk" : "routine", title: a.title,
      caption: "Today · " + formatMinute(a.plannedStartMinute), kind,
      steps: steps.length ? steps : [{ name: a.title, seconds: Math.min(10800, Math.max(1, a.plannedEndMinute - a.plannedStartMinute) * 60), reps: 0, rest: false }],
    };
  }));
  // Keep the watch response bounded even when every saved flow has 60 sets.
  const workouts: (typeof main[number] | typeof routine[number] | ReturnType<typeof watchFlow> | typeof gym[number])[] = [
    ...main, ...gym.filter(r => !day.onVacation && r.scheduled), ...routine,
  ].slice(0,16);
  let size = JSON.stringify(workouts).length;
  for (const { id, flow } of saved.slice(0, 15)) {
    if (workouts.length >= 16) break;
    const item = watchFlow(id, flow, "Saved workout");
    size += JSON.stringify(item).length + 1;
    if (size > 500000) break;
    workouts.push(item);
  }
  for (const item of gym) {
    if (workouts.length >= 16) break;
    if (workouts.includes(item)) continue;
    size += JSON.stringify(item).length + 1;
    if (size > 500000) break;
    workouts.push(item);
  }
  return {
    date, owner: hashToken("wear:" + ctx.userId),
    workouts,
  };
}
