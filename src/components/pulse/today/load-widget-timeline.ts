import "server-only";

import type { Ctx } from "@/lib/context";
import { formatMinute, instantToLocalMinute, localDayBounds, todayIn } from "@/lib/time";
import { getDay } from "@/modules/day/application/plan";
import { getWaterLogs } from "@/modules/nutrition/application/water";
import { getPlanForDate, getScheduledSession, listPausedProgrammes } from "@/modules/training/application/programme";
import { listWorkoutsForDay } from "@/modules/training/application/sessions";
import { KIND_LABEL } from "../training/routes";
import { scheduledWorkoutDetails } from "./load-today";
import { isDefaultWorkoutBlock, workoutMinute, workoutSlot } from "./timeline-workout-model";

export async function loadWidgetTimeline(ctx: Ctx) {
  const now = new Date();
  const date = todayIn(ctx.tz, now);
  const minuteOf = (at: Date) => instantToLocalMinute(at, date, ctx.tz);
  const plan = getPlanForDate(ctx, date);
  const [day, water, history, scheduled, hideLegacy] = await Promise.all([
    getDay(ctx, date),
    getWaterLogs(ctx, date),
    listWorkoutsForDay(ctx, date),
    getScheduledSession(ctx, date, { plan, includeRunGuard: false }),
    plan.then(async (active) => active === null && (await listPausedProgrammes(ctx)).length > 0),
  ]);
  const activities = hideLegacy ? day.activities.filter((block) => !isDefaultWorkoutBlock(block)) : day.activities;
  const workout = !day.onVacation && scheduled ? scheduledWorkoutDetails(scheduled) : null;
  const match = workout ? workoutSlot(activities, workout) : undefined;
  const slot = activities.find((block) => block.id === match);
  const session = scheduled?.session;
  const linked = session && activities.some((block) => block.trainingSessionId === session.id);
  const finished = slot?.status === "skipped" || (slot?.status === "completed" && slot.category === workout?.kind);
  const showWorkout = workout && !linked && (!session ? !finished : session.status === "in_progress");

  const rows = [
    ...activities.filter((block) => !(showWorkout && block.id === match)).map((block) => ({
      title: block.title, status: block.status,
      minute: block.actualStartAt ? minuteOf(block.actualStartAt) : block.plannedStartMinute,
    })),
    ...water.map((log) => ({ title: `${log.amountMl} mL water`, status: "logged", minute: minuteOf(new Date(log.loggedAt)) })),
    ...history.map((entry) => ({
      title: entry.name ?? KIND_LABEL[entry.kind] ?? "Workout", status: "completed", minute: minuteOf(entry.startedAt),
    })),
  ];
  if (showWorkout) rows.push({
    title: workout.title, status: session ? "in_progress" : "upcoming", minute: workoutMinute(activities, workout, match) ?? Infinity,
  });

  return {
    date,
    updatedAt: now.getTime(),
    expiresAt: localDayBounds(date, ctx.tz).end.getTime(),
    rows: rows.sort((a, b) => a.minute - b.minute).slice(0, 160).map(({ minute, title, status }) => ({
      time: Number.isFinite(minute) ? formatMinute(minute) : "—",
      title: title.slice(0, 160),
      status,
    })),
  };
}
