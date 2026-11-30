import { uuidv7 } from "uuidv7";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { defaultRulesFromPrefs } from "../domain/defaults";
import { existingKinds } from "../infrastructure/rules-repository";

/**
 * Creates the default rules for kinds the user has no rule for yet (including ones they
 * deleted: those stay deleted). Idempotent. Rules start on only if the user chose them at onboarding.
 */
export async function syncRulesFromPrefs(ctx: Ctx): Promise<{ created: number }> {
  const settings = await db.userSettings.findUnique({
    where: { userId: ctx.userId },
    select: { reminderPrefs: true, wakeMinute: true, bedMinute: true },
  });
  if (!settings) return { created: 0 };
  const have = await existingKinds(db, ctx.userId);
  const missing = defaultRulesFromPrefs(settings.reminderPrefs, settings).filter((r) => !have.has(r.kind));
  if (missing.length === 0) return { created: 0 };
  const res = await db.reminderRule.createMany({
    data: missing.map((r) => ({
      id: uuidv7(),
      userId: ctx.userId,
      kind: r.kind,
      enabled: r.enabled,
      schedule: r.schedule,
      respectQuietHours: r.respectQuietHours,
    })),
  });
  return { created: res.count };
}
