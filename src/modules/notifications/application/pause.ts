import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import { addDays } from "@/lib/local-date";
import { localDayBounds, todayIn } from "@/lib/time";
import { pauseUntilSchema, snoozeAllSchema, type PauseUntilInput, type SnoozeAllInput } from "../schemas";

const MAX_PAUSE_MS = 7 * 24 * 60 * 60_000;

async function setSnooze(userId: string, until: Date | null): Promise<{ until: Date | null }> {
  await db.reminderRule.updateMany({
    where: { userId, deletedAt: null },
    data: { snoozedUntil: until, version: { increment: 1 } },
  });
  return { until };
}

/** Pause every reminder for a number of minutes. */
export async function snoozeAll(ctx: Ctx, raw: SnoozeAllInput, now: Date = new Date()): Promise<{ until: Date | null }> {
  const { minutes } = snoozeAllSchema.parse(raw);
  return setSnooze(ctx.userId, new Date(now.getTime() + minutes * 60_000));
}

/** Pause every reminder until a given instant (at most a week away). */
export async function pauseUntil(ctx: Ctx, raw: PauseUntilInput, now: Date = new Date()): Promise<{ until: Date | null }> {
  const { until } = pauseUntilSchema.parse(raw);
  if (until.getTime() <= now.getTime()) throw new InvalidInputError("Choose a time in the future.");
  if (until.getTime() - now.getTime() > MAX_PAUSE_MS) throw new InvalidInputError("Reminders can be paused for up to a week.");
  return setSnooze(ctx.userId, until);
}

/** Pause until local midnight, in the user's timezone. */
export async function pauseUntilTomorrow(ctx: Ctx, now: Date = new Date()): Promise<{ until: Date | null }> {
  const tomorrow = addDays(todayIn(ctx.tz, now), 1);
  return pauseUntil(ctx, { until: localDayBounds(tomorrow, ctx.tz).start }, now);
}

export async function resumeAll(ctx: Ctx): Promise<{ until: Date | null }> {
  return setSnooze(ctx.userId, null);
}

/** When the current pause ends, or null when reminders are not paused. */
export async function getPausedUntil(ctx: Ctx, now: Date = new Date()): Promise<Date | null> {
  const row = await db.reminderRule.aggregate({
    where: { userId: ctx.userId, deletedAt: null, snoozedUntil: { gt: now } },
    _max: { snoozedUntil: true },
  });
  return row._max.snoozedUntil;
}
