import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import { quietHoursFromSettings } from "../domain/quiet-settings";
import type { QuietHours } from "../domain/types";
import { quietHoursSchema, type QuietHoursInput } from "../schemas";

export async function getQuietHours(ctx: Ctx): Promise<QuietHours | null> {
  const row = await db.userSettings.findUnique({
    where: { userId: ctx.userId },
    select: { quietHoursStartMinute: true, quietHoursEndMinute: true, reminderPrefs: true },
  });
  return row ? quietHoursFromSettings(row) : null;
}

/** Times go to the UserSettings columns; the on/off switch is kept in reminderPrefs.quietHours. */
export async function setQuietHours(ctx: Ctx, raw: QuietHoursInput): Promise<QuietHours> {
  const input = quietHoursSchema.parse(raw);
  if (input.enabled && input.startMinute === input.endMinute) {
    throw new InvalidInputError("Quiet hours need different start and end times.");
  }
  await db.$transaction(async (tx) => {
    const before = await tx.userSettings.findUnique({ where: { userId: ctx.userId } });
    if (!before) throw new InvalidInputError("Settings not found.");
    const prefs =
      before.reminderPrefs && typeof before.reminderPrefs === "object" && !Array.isArray(before.reminderPrefs)
        ? (before.reminderPrefs as Record<string, unknown>)
        : {};
    const after = await tx.userSettings.update({
      where: { userId: ctx.userId },
      data: {
        quietHoursStartMinute: input.startMinute,
        quietHoursEndMinute: input.endMinute,
        reminderPrefs: { ...prefs, quietHours: { enabled: input.enabled, startMinute: input.startMinute, endMinute: input.endMinute } },
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, { userId: ctx.userId, entity: "user_settings", entityId: after.id, action: "update", before, after, actor: "user" });
  });
  return input;
}
