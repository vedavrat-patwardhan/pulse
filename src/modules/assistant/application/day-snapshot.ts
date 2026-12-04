import type { Ctx } from "@/lib/context";
import { formatMinute, instantToLocalMinute } from "@/lib/time";
import { getDay } from "@/modules/day";
import { listTemplates } from "@/modules/routine";
import { routineSnapshotLines } from "../domain/context";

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
      .map((a) => `${formatMinute(a.plannedStartMinute)} ${a.title} [${a.category}, ${STATUS_LABEL[a.status] ?? a.status}] ${a.id}`);
  } catch {
    return [];
  }
}

export const nowMinute = (now: Date, today: string, tz: string) => instantToLocalMinute(now, today, tz);

/** The routines snapshot for the per-turn context, so routine edits need no get_routines round trip. Never throws. */
export async function routineLines(ctx: Ctx): Promise<string[]> {
  try {
    const templates = await listTemplates(ctx);
    return routineSnapshotLines(
      templates.map((t) => ({ id: t.id, name: t.name, active: t.active, items: t.items.map((i) => ({ id: i.id, title: i.title, category: i.category, startMinute: i.startMinute })) })),
    );
  } catch {
    return [];
  }
}
