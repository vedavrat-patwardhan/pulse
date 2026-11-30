import type { Ctx } from "@/lib/context";
import { formatMinute, instantToLocalMinute } from "@/lib/time";
import { getDay } from "@/modules/day";

const STATUS_LABEL: Record<string, string> = {
  upcoming: "upcoming",
  in_progress: "in progress",
  paused: "paused",
  completed: "done",
  skipped: "skipped",
};

/** One compact line per planned activity of `today`, for the per-turn context. Never throws: the context is a nicety. */
export async function planLines(ctx: Ctx, today: string): Promise<string[]> {
  try {
    const day = await getDay(ctx, today);
    return day.activities
      .filter((a) => a.category !== "work")
      .map((a) => `${formatMinute(a.plannedStartMinute)} ${a.title} [${STATUS_LABEL[a.status] ?? a.status}]`);
  } catch {
    return [];
  }
}

export const nowMinute = (now: Date, today: string, tz: string) => instantToLocalMinute(now, today, tz);
