import { db } from "@/lib/db";
import { toDbDate } from "@/lib/local-date";
import { localDayBounds } from "@/lib/time";

// Read queries for the API that no module use case offers as-is (ranges, no side effects).
// Every one filters by userId and leaves out soft-deleted rows.

const dateRange = (from: string, to: string) => ({ gte: toDbDate(from), lte: toDbDate(to) });
const instantRange = (from: string, to: string, tz: string) => ({
  gte: localDayBounds(from, tz).start,
  lt: localDayBounds(to, tz).end,
});

export function trainingSessions(userId: string, from: string, to: string) {
  return db.trainingSession.findMany({
    where: { userId, deletedAt: null, localDate: dateRange(from, to) },
    orderBy: { startedAt: "asc" },
    include: {
      sessionTemplate: { select: { name: true } },
      exercises: {
        where: { deletedAt: null },
        orderBy: { order: "asc" },
        include: {
          exercise: { select: { name: true } },
          sets: { where: { deletedAt: null }, orderBy: { setIndex: "asc" } },
        },
      },
      intervals: { orderBy: { order: "asc" } },
    },
  });
}

export function personalRecords(userId: string, from: string, to: string, tz: string) {
  return db.personalRecord.findMany({
    where: { userId, achievedAt: instantRange(from, to, tz) },
    orderBy: { achievedAt: "asc" },
    include: { exercise: { select: { name: true } } },
  });
}

export function meals(userId: string, from: string, to: string) {
  return db.meal.findMany({
    where: { userId, deletedAt: null, localDate: dateRange(from, to) },
    orderBy: [{ localDate: "asc" }, { loggedAt: "asc" }],
    include: {
      entries: {
        where: { deletedAt: null },
        orderBy: { loggedAt: "asc" },
        include: { food: { select: { name: true } }, recipe: { select: { name: true } } },
      },
    },
  });
}

/** The day's plan if one exists. Unlike the Plan screen, this never creates one. */
export function dayPlan(userId: string, date: string) {
  return db.dailyPlan.findUnique({
    where: { userId_localDate: { userId, localDate: toDbDate(date) } },
    include: {
      sourceTemplate: { select: { name: true } },
      activities: { where: { userId, deletedAt: null }, orderBy: [{ plannedStartMinute: "asc" }, { sortOrder: "asc" }] },
    },
  });
}

export function metricRows(userId: string, from: string, to: string, tz: string) {
  return db.healthMetric.findMany({
    where: { userId, deletedAt: null, measuredAt: instantRange(from, to, tz) },
    orderBy: { measuredAt: "asc" },
  });
}

export function measurementRows(userId: string, from: string, to: string, tz: string) {
  return db.bodyMeasurement.findMany({
    where: { userId, deletedAt: null, measuredAt: instantRange(from, to, tz) },
    orderBy: { measuredAt: "asc" },
  });
}
