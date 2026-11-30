import type { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { findSettings, updateSettingsIfVersion } from "../infrastructure/settings-repository";
import { updateSettingsInputSchema, type UpdateSettingsInput } from "./settings-schema";

export async function getSettings(ctx: Ctx) {
  const settings = await findSettings(db, ctx.userId);
  if (!settings) throw new NotFoundError("UserSettings");
  return settings;
}

/**
 * Applies a partial settings update guarded by `baseVersion`. Throws ConflictError
 * when the stored version differs. Writes an AuditLog row with before/after.
 */
export async function updateSettings(ctx: Ctx, rawInput: UpdateSettingsInput) {
  const { baseVersion, patch } = updateSettingsInputSchema.parse(rawInput);

  return db.$transaction(async (tx) => {
    const before = await findSettings(tx, ctx.userId);
    if (!before) throw new NotFoundError("UserSettings");
    if (before.version !== baseVersion) {
      throw new ConflictError("UserSettings", before.id, before.version);
    }

    const changed = await updateSettingsIfVersion(
      tx,
      ctx.userId,
      baseVersion,
      patch as Prisma.UserSettingsUpdateManyMutationInput,
    );
    if (changed === 0) {
      // Lost a race between the read above and the compare-and-set.
      const current = await findSettings(tx, ctx.userId);
      throw new ConflictError("UserSettings", before.id, current?.version ?? before.version);
    }

    const after = await findSettings(tx, ctx.userId);
    if (!after) throw new NotFoundError("UserSettings");

    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "user_settings",
      entityId: after.id,
      action: "update",
      before,
      after,
      actor: "user",
    });
    return after;
  });
}
