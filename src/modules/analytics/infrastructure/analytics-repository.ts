import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { fromDbDate, toDbDate } from "@/lib/local-date";

// Aggregation queries for DailySummary and Insights. EVERY query filters by userId and excludes soft-deleted rows.
// Dates cross this boundary as "YYYY-MM-DD" strings.

type Client = Prisma.TransactionClient | typeof db;

export type ActivityCountRow = { d: string; planned: number; completed: number; skipped: number };
export type NutritionRow = {
  d: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number | null;
};
export type VolumeRow = { d: string; volume: number };

/** Planned / completed / skipped per plan date. Optional activities count only once started or decided; "work" never counts. */
export function activityCounts(userId: string, from: string, to: string): Promise<ActivityCountRow[]> {
  return db.$queryRaw<ActivityCountRow[]>`
    SELECT to_char(p.local_date, 'YYYY-MM-DD') AS d,
      COUNT(*) FILTER (WHERE NOT (a.is_optional AND a.status = 'upcoming'))::int AS planned,
      COUNT(*) FILTER (WHERE a.status = 'completed')::int AS completed,
      COUNT(*) FILTER (WHERE a.status = 'skipped')::int AS skipped
    FROM planned_activity a
    JOIN daily_plan p ON p.id = a.daily_plan_id
    WHERE a.user_id = ${userId}::uuid AND p.user_id = ${userId}::uuid
      AND a.deleted_at IS NULL AND a.category <> 'work'
      AND p.local_date BETWEEN ${from}::date AND ${to}::date
    GROUP BY p.local_date`;
}

/** Macro totals per meal date from live (not deleted) entries. fibre is null when no entry that day recorded it. */
export function nutritionTotals(userId: string, from: string, to: string): Promise<NutritionRow[]> {
  return db.$queryRaw<NutritionRow[]>`
    SELECT to_char(m.local_date, 'YYYY-MM-DD') AS d,
      SUM(e.kcal)::float8 AS kcal, SUM(e.protein_g)::float8 AS protein_g,
      SUM(e.carbs_g)::float8 AS carbs_g, SUM(e.fat_g)::float8 AS fat_g,
      SUM(e.fibre_g)::float8 AS fibre_g
    FROM meal_entry e
    JOIN meal m ON m.id = e.meal_id
    WHERE e.user_id = ${userId}::uuid AND m.user_id = ${userId}::uuid
      AND e.deleted_at IS NULL AND m.deleted_at IS NULL
      AND m.local_date BETWEEN ${from}::date AND ${to}::date
    GROUP BY m.local_date`;
}

/** Load volume (kg x reps of non-warm-up sets with both values) per session date, completed sessions only. */
export function trainingVolumeByDay(userId: string, from: string, to: string): Promise<VolumeRow[]> {
  return db.$queryRaw<VolumeRow[]>`
    SELECT to_char(s.local_date, 'YYYY-MM-DD') AS d, SUM(es.weight_kg * es.reps)::float8 AS volume
    FROM exercise_set es
    JOIN session_exercise se ON se.id = es.session_exercise_id
    JOIN training_session s ON s.id = se.session_id
    WHERE es.user_id = ${userId}::uuid AND se.user_id = ${userId}::uuid AND s.user_id = ${userId}::uuid
      AND es.deleted_at IS NULL AND se.deleted_at IS NULL AND s.deleted_at IS NULL
      AND s.status = 'completed' AND es.kind <> 'warmup'
      AND es.weight_kg IS NOT NULL AND es.reps IS NOT NULL AND es.weight_kg > 0
      AND s.local_date BETWEEN ${from}::date AND ${to}::date
    GROUP BY s.local_date`;
}

export async function waterByDay(userId: string, from: string, to: string): Promise<Map<string, number>> {
  const rows = await db.waterLog.groupBy({
    by: ["localDate"],
    where: { userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    _sum: { amountMl: true },
  });
  return new Map(rows.map((r) => [fromDbDate(r.localDate), r._sum.amountMl ?? 0]));
}

export function sleepRows(userId: string, from: string, to: string) {
  return db.sleepLog.findMany({
    where: { userId, deletedAt: null, wakeDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { id: true, wakeDate: true, durationMin: true, bedtimeAt: true, wakeAt: true, source: true },
    orderBy: { wakeDate: "asc" },
  });
}

export function stepRows(userId: string, from: string, to: string) {
  return db.stepLog.findMany({
    where: { userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { id: true, localDate: true, steps: true, source: true },
    orderBy: { localDate: "asc" },
  });
}

export function checkInRows(userId: string, from: string, to: string) {
  return db.dailyCheckIn.findMany({
    where: { userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: {
      id: true, localDate: true, energy: true, mood: true, stress: true, soreness: true, fatigue: true,
      motivation: true, recovery: true,
    },
    orderBy: { localDate: "asc" },
  });
}

export async function painMaxByDay(userId: string, from: string, to: string): Promise<Map<string, number>> {
  const rows = await db.painLog.groupBy({
    by: ["localDate"],
    where: { userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    _max: { intensity: true },
  });
  return new Map(rows.flatMap((r) => (r._max.intensity === null ? [] : [[fromDbDate(r.localDate), r._max.intensity] as const])));
}

/** Pain entries (area, intensity) for report wording. */
export function painRows(userId: string, from: string, to: string) {
  return db.painLog.findMany({
    where: { userId, deletedAt: null, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { localDate: true, bodyArea: true, intensity: true },
  });
}

/** Completed training sessions in a local date range. */
export function completedSessions(userId: string, from: string, to: string) {
  return db.trainingSession.findMany({
    where: { userId, deletedAt: null, status: "completed", localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { id: true, kind: true, localDate: true, startedAt: true, endedAt: true, pausedMs: true, distanceM: true, durationSec: true },
    orderBy: { startedAt: "asc" },
  });
}

/** Measurements of one HealthMetric type (or several) within an instant window, oldest first. */
export function metricRows(userId: string, types: Array<"weight" | "body_fat_pct" | "skeletal_muscle_mass" | "resting_hr" | "vo2max">, start: Date, end: Date) {
  return db.healthMetric.findMany({
    where: { userId, deletedAt: null, type: { in: types }, measuredAt: { gte: start, lt: end } },
    select: { id: true, type: true, value: true, unit: true, measuredAt: true, source: true },
    orderBy: { measuredAt: "asc" },
  });
}

export function waistRows(userId: string, start: Date, end: Date) {
  return db.bodyMeasurement.findMany({
    where: { userId, deletedAt: null, site: { in: ["waist_navel", "waist_narrowest"] }, measuredAt: { gte: start, lt: end } },
    select: { id: true, site: true, valueCm: true, measuredAt: true, source: true },
    orderBy: { measuredAt: "asc" },
  });
}

/** Working (non-warm-up) sets with a load and reps, from completed sessions in a date range. */
export function workingSets(userId: string, from: string, to: string) {
  return db.exerciseSet.findMany({
    where: {
      userId,
      deletedAt: null,
      kind: { not: "warmup" },
      weightKg: { gt: 0 },
      reps: { gt: 0 },
      sessionExercise: {
        deletedAt: null,
        session: { deletedAt: null, status: "completed", localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
      },
    },
    select: {
      weightKg: true,
      reps: true,
      sessionExercise: { select: { exerciseId: true, exercise: { select: { name: true } }, session: { select: { localDate: true } } } },
    },
  });
}

export function personalRecords(userId: string, start: Date, end: Date) {
  return db.personalRecord.findMany({
    where: { userId, achievedAt: { gte: start, lt: end } },
    select: { id: true, type: true, qualifier: true, value: true, unit: true, achievedAt: true, exercise: { select: { name: true } } },
    orderBy: { achievedAt: "desc" },
    take: 200,
  });
}

export async function targetSettings(userId: string) {
  const [settings, history] = await Promise.all([
    db.userSettings.findUnique({
      where: { userId },
      select: {
        kcalTarget: true, proteinMinG: true, proteinMaxG: true, fatMinG: true, fatMaxG: true, fibreTargetG: true,
        waterTargetMl: true, stepsTarget: true, sleepTargetMinMin: true, sleepTargetMaxMin: true,
      },
    }),
    db.targetHistory.findMany({ where: { userId }, select: { effectiveFrom: true, snapshot: true }, orderBy: { effectiveFrom: "asc" } }),
  ]);
  return { settings, history };
}

export function findSummaryRows(client: Client, userId: string, from: string, to: string) {
  return client.dailySummary.findMany({
    where: { userId, localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    orderBy: { localDate: "asc" },
  });
}
