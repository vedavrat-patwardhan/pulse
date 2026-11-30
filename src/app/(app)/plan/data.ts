import "server-only";
import { db } from "@/lib/db";
import { normalizeWeekStart, type WeekStart } from "@/components/pulse/plan/plan-logic";

/** UserSettings.weekStartsOn (Monday by default), narrowed to what the calendar supports. */
export async function getWeekStartsOn(userId: string): Promise<WeekStart> {
  const settings = await db.userSettings.findUnique({ where: { userId }, select: { weekStartsOn: true } });
  return normalizeWeekStart(settings?.weekStartsOn);
}
