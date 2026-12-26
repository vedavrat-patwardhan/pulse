import { scheduledGym } from "@/modules/gym/store";
import "server-only";

import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/time";
import { getDay, getWeek } from "@/modules/day";
import { summarizeDay } from "@/modules/day/domain/summary";
import { getNutritionDay } from "@/modules/nutrition";
import { getCheckIn, getPainWarnings } from "@/modules/recovery";
import { getSleepRange } from "@/modules/sleep";
import { getStepsRange } from "@/modules/steps";
import { getActiveSession, getScheduledSession, type ScheduledSession } from "@/modules/training";
import { getPlanForDate, listPausedProgrammes } from "@/modules/training/application/programme";
import { listWorkoutsForDay, resolveTemplateFor } from "@/modules/training/application/sessions";
import { adjustSets } from "@/modules/training/domain/programme";
import { estimateFlowMinutes, readFlow } from "@/modules/training/domain/flow";
import { buildTimeline, type RunPrescription } from "@/modules/training/domain/run";
import { weekStartOf } from "./activity-model";
import { isDefaultWorkoutBlock, type TimelineBlock, type TimelineWorkout } from "./timeline-workout-model";
import type { Loaded, TodayExtras } from "./today-model";

async function settle<T>(label: string, work: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    console.error(`[today] failed to load ${label}:`, error instanceof Error ? error.message : error);
    return { ok: false };
  }
}

type GuidedStep = { exerciseId: string; durationSec: number; notes?: string };
function guidedSteps(prescription: unknown): GuidedStep[] {
  if (!prescription || typeof prescription !== "object" || !("steps" in prescription) || !Array.isArray(prescription.steps)) return [];
  return prescription.steps.filter((step) => step && typeof step.exerciseId === "string" && typeof step.durationSec === "number");
}

async function exerciseNames(ctx: Ctx, steps: GuidedStep[]) {
  if (!steps.length) return new Map<string, string>();
  const exercises = await db.exercise.findMany({
    where: { id: { in: steps.map((step) => step.exerciseId) }, OR: [{ userId: null }, { userId: ctx.userId }] },
    select: { id: true, name: true },
  });
  return new Map(exercises.map(({ id, name }) => [id, name]));
}

function guidedDetails(steps: GuidedStep[], names: Map<string, string>) {
  return steps.flatMap((step) => {
    const name = names.get(step.exerciseId);
    return name ? [{ name, seconds: step.durationSec, notes: step.notes }] : [];
  });
}

async function getRoutineSteps(ctx: Ctx, date: string, blocks: TimelineBlock[], plan: ReturnType<typeof getPlanForDate>) {
  const kinds = [...new Set(blocks.filter((block) => block.status === "upcoming").map((block) => block.category))].filter(
    (kind) => kind === "yoga" || kind === "mobility" || kind === "breathwork",
  );
  const routines = await Promise.all(kinds.map(async (kind) => {
    const resolved = await resolveTemplateFor(ctx, date, kind, plan);
    return [kind, guidedSteps(resolved?.prescription)] as const;
  }));
  const names = await exerciseNames(ctx, routines.flatMap(([, steps]) => steps));
  return Object.fromEntries(routines.map(([kind, steps]) => [kind, guidedDetails([...steps], names)]));
}

export function scheduledWorkoutDetails(plan: ScheduledSession) {
  const { template } = plan;
  const prescription = { ...(template.prescription ?? {}), ...(plan.prescription ?? {}) };
  const flow = readFlow(prescription);
  return {
    prescription, flow, kind: template.kind, title: flow?.name ?? template.name,
    startMinute: typeof prescription.startMinute === "number" ? prescription.startMinute : null,
  };
}

async function toTimelineWorkout(ctx: Ctx, plan: ScheduledSession | null): Promise<TimelineWorkout | null> {
  if (!plan) return null;
  const { template } = plan;
  const { prescription, flow, kind, title, startMinute } = scheduledWorkoutDetails(plan);
  const guided = guidedSteps(prescription);
  const factor = typeof prescription.volumeFactor === "number" ? prescription.volumeFactor : null;
  const run = Array.isArray(prescription.blocks) && template.kind === "run"
    ? buildTimeline(prescription as unknown as RunPrescription)
    : null;
  const durationMin = run ? Math.ceil(run.totalSec / 60) : template.targetDurationMin ?? (flow ? estimateFlowMinutes(flow) : null);
  return {
    id: template.id,
    title, kind, startMinute,
    durationMin,
    flow,
    summary: run ? plan.summary : template.notes,
    session: plan.session,
    exercises: [
      ...template.exercises.map((exercise) => ({
        name: exercise.name, sets: adjustSets(exercise.targetSets, factor), repsMin: exercise.targetRepsMin,
        repsMax: exercise.targetRepsMax, seconds: exercise.targetDurationSec, restSec: exercise.restSec, notes: exercise.notes,
      })),
      ...guidedDetails(guided, await exerciseNames(ctx, guided)),
    ],
  };
}

export async function loadToday(ctx: Ctx, date: string, weekRequest = getWeek(ctx, weekStartOf(date))) {
  const serverNow = Date.now();
  const today = todayIn(ctx.tz, new Date(serverNow));
  const weekStart = weekStartOf(date);
  const shared = { today, date, tz: ctx.tz, serverNow, weekStart };
  const plan = getPlanForDate(ctx, date);
  const pausedWithoutReplacement = date >= today ? plan.then((active) => active === null ? listPausedProgrammes(ctx).then((paused) => paused.length > 0) : false) : Promise.resolve(false);
  const scheduledRequest = getScheduledSession(ctx, date, { plan, includeRunGuard: date === today });
  const gymRequest = settle("gym schedule", () => date < today ? Promise.resolve([]) : scheduledGym(ctx, date));
  const scheduledWorkout = settle("training schedule", async () => toTimelineWorkout(ctx, await scheduledRequest));

  if (date > today) {
    const day = await weekRequest.then((week) => week.find((entry) => entry.localDate === date));
    const activities = day?.activities ?? [];
    const vacation = day?.onVacation ?? false;
    const [workout, routine, hideLegacy, gym] = await Promise.all([
      scheduledWorkout,
      settle("guided routines", () => vacation ? Promise.resolve({}) : getRoutineSteps(ctx, date, activities, plan)),
      pausedWithoutReplacement, gymRequest,
    ]);
    return { ...shared, kind: "preview" as const, activities: hideLegacy ? activities.filter((block) => !isDefaultWorkoutBlock(block)) : activities,
      gym: !vacation && gym.ok ? gym.data : [],
      workout: !vacation && workout.ok ? workout.data : null,
      routine: routine.ok ? routine.data : {},
      vacation,
    };
  }

  const dayRequest = getDay(ctx, date);
  const [day, week, nutrition, checkIn, sleep, steps, pain, training, workouts, workout, routine, hideLegacy, gym] = await Promise.all([
    dayRequest,
    weekRequest,
    settle("nutrition", async () => {
      const n = await getNutritionDay(ctx, { localDate: date });
      return {
        meals: n.meals.map((m) => ({
          type: m.type,
          mealId: m.mealId,
          kcal: m.totals.kcal,
          proteinG: m.totals.proteinG,
          entries: m.entries.length,
        })),
        kcal: n.totals.kcal,
        kcalTarget: n.targets.kcalTarget,
        proteinG: n.totals.proteinG,
        proteinMinG: n.targets.proteinMinG,
        proteinMaxG: n.targets.proteinMaxG,
        waterTargetMl: n.water.targetMl,
        waterLogs: n.water.logs,
      };
    }),
    settle("check-in", () => getCheckIn(ctx, date)),
    // Sleep belongs to the day you woke up: the viewed date is the wake date.
    settle("sleep", async () => {
      const r = await getSleepRange(ctx, { from: date, to: date });
      return { night: r.days[0]?.night ?? null, targets: r.targets };
    }),
    settle("steps", async () => {
      const r = await getStepsRange(ctx, { from: date, to: date });
      return { day: r.days[0] ?? null, target: r.target };
    }),
    settle("pain warnings", () => getPainWarnings(ctx)),
    settle("training", async () => {
      const [active, scheduled] = await Promise.all([getActiveSession(ctx), scheduledRequest]);
      return {
        active: active ? { id: active.id, kind: active.kind } : null,
        runGuardMessage: scheduled?.runGuard?.message ?? null,
      };
    }),
    settle("workout history", () => listWorkoutsForDay(ctx, date)),
    scheduledWorkout,
    settle("guided routines", async () => {
      const day = await dayRequest;
      return day.onVacation ? {} : getRoutineSteps(ctx, date, day.activities, plan);
    }),
    pausedWithoutReplacement, gymRequest,
  ]);
  const extras: TodayExtras = { nutrition, checkIn, sleep, steps, pain, training };
  // Only days that already have a plan carry a figure; the viewed day is overridden live on the client.
  const weekPct = week.map((d) => (d.plan ? summarizeDay(d.activities, 0, { onVacation: d.onVacation }).completionPct : null));

  return { ...shared, kind: "day" as const, activities: hideLegacy ? day.activities.filter((block) => !isDefaultWorkoutBlock(block)) : day.activities, nowMinute: day.nowMinute,
    vacation: day.vacation, weekPct, extras,
    gym: !day.onVacation && gym.ok ? gym.data : [],
    workout: !day.onVacation && workout.ok ? workout.data : null,
    routine: routine.ok ? routine.data : {},
    history: workouts.ok ? workouts.data.map((entry) => ({
      ...entry, startedAt: entry.startedAt.toISOString(), endedAt: entry.endedAt?.toISOString() ?? null,
    })) : [],
  };
}

export type TodayPayload = Awaited<ReturnType<typeof loadToday>>;
