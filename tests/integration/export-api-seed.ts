import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";

/** The day every fixture row falls on (a past date, so no use case rejects it as "future"). */
export const SEED_DATE = "2026-11-10";
const date = (d: string) => new Date(`${d}T00:00:00.000Z`);

/**
 * One row (or one small tree) in most modules for `userId`. Returns the ids by table so tests can check
 * what an export or API call contains. `tag` is mixed into free text to tell users' rows apart.
 */
export async function seedUser(db: PrismaClient, userId: string, tag: string) {
  const ids: Record<string, string> = {};
  const id = (table: string) => (ids[table] = randomUUID());
  const noon = new Date(`${SEED_DATE}T06:30:00.000Z`);

  await db.waterLog.create({ data: { id: id("water_logs"), userId, amountMl: 500, loggedAt: noon, localDate: date(SEED_DATE) } });
  await db.waterLog.create({ data: { id: id("water_logs_outside"), userId, amountMl: 250, loggedAt: new Date("2026-10-01T06:30:00Z"), localDate: date("2026-10-01") } });
  await db.waterLog.create({
    data: { id: id("water_logs_deleted"), userId, amountMl: 100, loggedAt: noon, localDate: date(SEED_DATE), deletedAt: new Date() },
  });
  await db.sleepLog.create({
    data: {
      id: id("sleep_logs"), userId, wakeDate: date(SEED_DATE), bedtimeAt: new Date("2026-11-09T17:30:00Z"),
      wakeAt: new Date("2026-11-10T00:30:00Z"), durationMin: 420, quality: 4,
    },
  });
  await db.dailyCheckIn.create({ data: { id: id("daily_check_ins"), userId, localDate: date(SEED_DATE), energy: 4, mood: 4, checkedInAt: noon } });
  await db.stepLog.create({ data: { id: id("step_logs"), userId, localDate: date(SEED_DATE), steps: 9000 } });
  await db.painLog.create({
    data: { id: id("pain_logs"), userId, occurredAt: noon, localDate: date(SEED_DATE), bodyArea: "knee", intensity: 3, type: "ache" },
  });
  // 20:00 UTC is 01:30 the next day in Asia/Kolkata: the export's local_date must say 2026-11-11.
  await db.healthMetric.create({
    data: {
      id: id("health_metrics"), userId, type: "weight", value: 80.4, unit: "kg", measuredAt: new Date(`${SEED_DATE}T20:00:00Z`),
      notes: `felt "great", really ${tag}\nsecond line`,
    },
  });
  await db.bodyMeasurement.create({
    data: { id: id("body_measurements"), userId, site: "waist_navel", valueCm: 88.5, enteredValue: 88.5, enteredUnit: "cm", measuredAt: noon },
  });

  const meal = await db.meal.create({ data: { id: id("meals"), userId, localDate: date(SEED_DATE), type: "lunch", loggedAt: noon } });
  await db.mealEntry.create({
    data: {
      id: id("meal_entries"), userId, mealId: meal.id, customName: `Dal ${tag}`, quantity: 1, unit: "serving",
      kcal: 400, proteinG: 22, carbsG: 50, fatG: 10, loggedAt: noon,
    },
  });

  const plan = await db.dailyPlan.create({ data: { id: id("daily_plans"), userId, localDate: date(SEED_DATE) } });
  await db.plannedActivity.create({
    data: { id: id("planned_activities"), userId, dailyPlanId: plan.id, title: `Gym ${tag}`, category: "gym", status: "completed", plannedStartMinute: 360, plannedEndMinute: 420 },
  });

  const exercise = await db.exercise.create({
    data: { id: id("custom_exercises"), userId, name: `Bench ${tag}`, kind: "strength", primaryMuscles: [], secondaryMuscles: [], loadType: "weight" },
  });
  const session = await db.trainingSession.create({
    data: { id: id("training_sessions"), userId, kind: "gym", localDate: date(SEED_DATE), startedAt: new Date(`${SEED_DATE}T01:00:00Z`), endedAt: new Date(`${SEED_DATE}T02:00:00Z`), durationSec: 3600, status: "completed" },
  });
  const sessionExercise = await db.sessionExercise.create({
    data: { id: id("session_exercises"), userId, sessionId: session.id, exerciseId: exercise.id, order: 0 },
  });
  await db.exerciseSet.create({
    data: { id: id("exercise_sets"), userId, sessionExerciseId: sessionExercise.id, setIndex: 0, kind: "working", reps: 8, weightKg: 60, completedAt: new Date(`${SEED_DATE}T01:30:00Z`) },
  });
  await db.personalRecord.create({
    data: { id: id("personal_records"), userId, exerciseId: exercise.id, type: "max_weight", value: 60, unit: "kg", achievedAt: new Date(`${SEED_DATE}T01:30:00Z`), sessionId: session.id },
  });
  await db.routineTemplate.create({ data: { id: id("routine_templates"), userId, name: `Gym day ${tag}`, recurrence: { type: "daily" } } });

  return { ids, all: Object.values(ids) };
}
