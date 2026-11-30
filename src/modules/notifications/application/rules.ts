import { uuidv7 } from "uuidv7";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, NotFoundError } from "@/lib/errors";
import { findRule, findRules, toRuleDto, type RuleDto } from "../infrastructure/rules-repository";
import {
  createRuleSchema,
  deleteRuleSchema,
  updateRuleSchema,
  type CreateRuleInput,
  type DeleteRuleInput,
  type UpdateRuleInput,
} from "../schemas";

export async function listRules(ctx: Ctx): Promise<RuleDto[]> {
  const rows = await findRules(db, ctx.userId);
  return rows.map(toRuleDto).filter((r): r is RuleDto => r !== null);
}

export async function createRule(ctx: Ctx, raw: CreateRuleInput): Promise<RuleDto> {
  const input = createRuleSchema.parse(raw);
  const row = await db.reminderRule.create({
    data: {
      id: uuidv7(),
      userId: ctx.userId,
      kind: input.kind,
      enabled: input.enabled,
      schedule: input.schedule,
      respectQuietHours: input.respectQuietHours,
    },
  });
  return toRuleDto(row)!;
}

export async function updateRule(ctx: Ctx, raw: UpdateRuleInput): Promise<RuleDto> {
  const input = updateRuleSchema.parse(raw);
  const row = await db.$transaction(async (tx) => {
    const existing = await findRule(tx, ctx.userId, input.id);
    if (!existing) throw new NotFoundError("ReminderRule");
    if (existing.version !== input.baseVersion) throw new ConflictError("ReminderRule", existing.id, existing.version);
    const res = await tx.reminderRule.updateMany({
      where: { id: existing.id, userId: ctx.userId, version: existing.version, deletedAt: null },
      data: {
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.schedule !== undefined ? { schedule: input.schedule } : {}),
        ...(input.respectQuietHours !== undefined ? { respectQuietHours: input.respectQuietHours } : {}),
        // A changed schedule is a new plan: forget the old "already sent" marker.
        ...(input.schedule !== undefined ? { lastSentAt: null } : {}),
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("ReminderRule", existing.id, existing.version + 1);
    return tx.reminderRule.findFirstOrThrow({ where: { id: existing.id, userId: ctx.userId } });
  });
  return toRuleDto(row)!;
}

export async function deleteRule(ctx: Ctx, raw: DeleteRuleInput): Promise<{ id: string }> {
  const input = deleteRuleSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const existing = await findRule(tx, ctx.userId, input.id);
    if (!existing) throw new NotFoundError("ReminderRule");
    await tx.reminderRule.updateMany({
      where: { id: existing.id, userId: ctx.userId },
      data: { deletedAt: new Date(), enabled: false, version: { increment: 1 } },
    });
    await writeAudit(tx, { userId: ctx.userId, entity: "reminder_rule", entityId: existing.id, action: "delete", before: existing, actor: "user" });
  });
  return { id: input.id };
}
