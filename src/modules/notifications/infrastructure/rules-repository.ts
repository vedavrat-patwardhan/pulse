import type { Prisma } from "@/generated/prisma/client";
import { scheduleSchema, type ReminderKind, type RuleForDue, type Schedule } from "../domain/types";

type Client = Prisma.TransactionClient;

/** Every query filters on userId; soft-deleted rules are excluded. */
export function findRules(client: Client, userId: string) {
  return client.reminderRule.findMany({ where: { userId, deletedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
}

export function findRule(client: Client, userId: string, id: string) {
  return client.reminderRule.findFirst({ where: { id, userId, deletedAt: null } });
}

/** Includes deleted rows: a kind the user removed is not silently re-created. */
export async function existingKinds(client: Client, userId: string): Promise<Set<ReminderKind>> {
  const rows = await client.reminderRule.findMany({ where: { userId }, select: { kind: true } });
  return new Set(rows.map((r) => r.kind as ReminderKind));
}

type RuleRow = Awaited<ReturnType<typeof findRules>>[number];

export type RuleDto = {
  id: string;
  kind: ReminderKind;
  enabled: boolean;
  schedule: Schedule;
  respectQuietHours: boolean;
  snoozedUntil: Date | null;
  version: number;
};

/** Rows with a schedule that no longer parses are skipped rather than breaking the page. */
export function toRuleDto(row: RuleRow): RuleDto | null {
  const schedule = scheduleSchema.safeParse(row.schedule);
  if (!schedule.success) return null;
  return {
    id: row.id,
    kind: row.kind as ReminderKind,
    enabled: row.enabled,
    schedule: schedule.data,
    respectQuietHours: row.respectQuietHours,
    snoozedUntil: row.snoozedUntil,
    version: row.version,
  };
}

export function toRuleForDue(row: RuleRow): RuleForDue | null {
  const dto = toRuleDto(row);
  return dto ? { ...dto, lastSentAt: row.lastSentAt } : null;
}
