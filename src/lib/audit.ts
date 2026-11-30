import { Prisma } from "@/generated/prisma/client";

export type AuditAction = Prisma.AuditLogCreateInput["action"];
export type AuditActor = Prisma.AuditLogCreateInput["actor"];

export type AuditEntry = {
  userId: string;
  entity: string;
  entityId?: string | null;
  action: AuditAction;
  before?: unknown;
  after?: unknown;
  actor: AuditActor;
};

function toJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (value === undefined || value === null) return Prisma.DbNull;
  // Round-trip so Dates etc. become plain JSON.
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** Write an audit row inside the caller's transaction so it commits atomically with the change. */
export async function writeAudit(tx: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      userId: entry.userId,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      action: entry.action,
      before: toJson(entry.before),
      after: toJson(entry.after),
      actor: entry.actor,
    },
  });
}
