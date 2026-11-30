import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { TARGET_KEYS, setTargetsSchema, type SetTargetsInput } from "../schemas";

/**
 * Updates the target fields on UserSettings (version-checked) and records a TargetHistory
 * snapshot effective from `effectiveFrom` (one row per date, updated in place), plus an
 * audit row. Backdating is allowed; future dates are not.
 */
export async function setTargets(ctx: Ctx, raw: SetTargetsInput) {
  const input = setTargetsSchema.parse(raw);
  if (input.effectiveFrom > todayIn(ctx.tz)) throw new InvalidInputError("Targets can apply from today or earlier.");
  const t = input.targets;
  if (t.proteinMinG != null && t.proteinMaxG != null && t.proteinMinG > t.proteinMaxG) throw new InvalidInputError("Protein: minimum can't exceed maximum.");
  if (t.fatMinG != null && t.fatMaxG != null && t.fatMinG > t.fatMaxG) throw new InvalidInputError("Fat: minimum can't exceed maximum.");
  if (t.sleepTargetMinMin != null && t.sleepTargetMaxMin != null && t.sleepTargetMinMin > t.sleepTargetMaxMin) {
    throw new InvalidInputError("Sleep target: minimum can't exceed maximum.");
  }

  return db.$transaction(async (tx) => {
    const before = await tx.userSettings.findUnique({ where: { userId: ctx.userId } });
    if (!before) throw new NotFoundError("UserSettings");
    if (before.version !== input.baseVersion) throw new ConflictError("UserSettings", before.id, before.version);

    const res = await tx.userSettings.updateMany({
      where: { userId: ctx.userId, version: input.baseVersion },
      data: { ...(t as Prisma.UserSettingsUpdateManyMutationInput), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("UserSettings", before.id, before.version + 1);
    const after = await tx.userSettings.findUniqueOrThrow({ where: { userId: ctx.userId } });

    await writeAudit(tx, { userId: ctx.userId, entity: "user_settings", entityId: after.id, action: "update", before, after, actor: "user" });

    const snapshot = Object.fromEntries(TARGET_KEYS.map((k) => [k, after[k]]));
    const effectiveFrom = toDbDate(input.effectiveFrom);
    const existing = await tx.targetHistory.findFirst({ where: { userId: ctx.userId, effectiveFrom } });
    if (existing) {
      await tx.targetHistory.updateMany({ where: { id: existing.id, userId: ctx.userId }, data: { snapshot } });
    } else {
      await tx.targetHistory.create({ data: { userId: ctx.userId, effectiveFrom, snapshot } });
    }
    return after;
  });
}
