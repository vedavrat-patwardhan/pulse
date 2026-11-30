import { db } from "@/lib/db";

/**
 * Current server row for a ConflictError's entity (`err.entity` is the Prisma model name), as plain
 * JSON for a "Saved version" display. Scoped by userId; null when gone.
 */
export async function loadSnapshot(
  userId: string,
  entity: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const where = { id, userId };
  let row: object | null = null;
  switch (entity) {
    case "PlannedActivity":
      row = await db.plannedActivity.findFirst({ where });
      break;
    case "MealEntry":
      row = await db.mealEntry.findFirst({ where });
      break;
    case "ExerciseSet":
      row = await db.exerciseSet.findFirst({ where });
      break;
    case "DailyCheckIn":
      row = await db.dailyCheckIn.findFirst({ where });
      break;
    case "StepLog":
      row = await db.stepLog.findFirst({ where });
      break;
    case "SleepLog":
      row = await db.sleepLog.findFirst({ where });
      break;
    case "HealthMetric":
      row = await db.healthMetric.findFirst({ where });
      break;
    case "BodyMeasurement":
      row = await db.bodyMeasurement.findFirst({ where });
      break;
    case "PainLog":
      row = await db.painLog.findFirst({ where });
      break;
    default:
      return null;
  }
  return row ? (JSON.parse(JSON.stringify(row)) as Record<string, unknown>) : null;
}
