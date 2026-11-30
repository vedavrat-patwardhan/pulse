import type { Prisma } from "@/generated/prisma/client";
import { uuidv7 } from "uuidv7";
import type { UndoPayload } from "../domain/undo";

type Client = Prisma.TransactionClient;

export type RecordedAction = { tool: string; summary: string; undo: UndoPayload };

/** Records one applied tool action (human summary + its inverse). Pass the transaction the change ran in when there is one. */
export async function recordAction(
  client: Client,
  p: { userId: string; conversationId: string; tool: string; summary: string; undo: UndoPayload },
): Promise<string> {
  const id = uuidv7();
  await client.assistantAction.create({
    data: {
      id,
      userId: p.userId,
      conversationId: p.conversationId,
      tool: p.tool,
      summary: p.summary,
      undo: p.undo as unknown as Prisma.InputJsonValue,
    },
  });
  return id;
}

/** Audit rows for a batch of changes made by Tempo on the user's behalf (one row per entity). */
export async function auditBatch(
  tx: Client,
  p: { userId: string; entity: string; ids: readonly string[]; action: "update" | "delete" | "restore" | "create"; actionId?: string; note?: unknown },
): Promise<void> {
  if (p.ids.length === 0) return;
  const after = JSON.parse(JSON.stringify({ via: "tempo", actionId: p.actionId ?? null, ...(p.note ? { note: p.note } : {}) })) as Prisma.InputJsonValue;
  await tx.auditLog.createMany({
    data: p.ids.map((entityId) => ({ userId: p.userId, entity: p.entity, entityId, action: p.action, after, actor: "user" as const })),
  });
}
