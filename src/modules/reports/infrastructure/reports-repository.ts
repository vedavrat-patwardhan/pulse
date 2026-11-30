import { db } from "@/lib/db";
import { fromDbDate, toDbDate } from "@/lib/local-date";

/** Workout activities (gym, run, yoga) in a plan-date range, with the status needed to count them. */
export async function workoutActivities(userId: string, from: string, to: string) {
  const rows = await db.plannedActivity.findMany({
    where: {
      userId,
      deletedAt: null,
      category: { in: ["gym", "run", "yoga"] },
      dailyPlan: { localDate: { gte: toDbDate(from), lte: toDbDate(to) } },
    },
    select: { status: true, isOptional: true, dailyPlan: { select: { localDate: true } } },
  });
  return rows.map((r) => ({ date: fromDbDate(r.dailyPlan.localDate), status: r.status, isOptional: r.isOptional }));
}
