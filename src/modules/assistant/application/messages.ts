import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/errors";
import { CONVERSATION_RETENTION_MS } from "../domain/constants";
import { totalInput, type AdvisorCall, type CallUsage } from "../domain/pricing";

export type ModelUsage = { call: CallUsage; model: string | null; advisor: AdvisorCall[] };
type MessageRow = { role: "user" | "assistant"; content: unknown; displayText?: string | null; usage?: ModelUsage };

/** Two requests wrote to the same conversation at once. */
export class BusyError extends Error {
  readonly code = "BUSY" as const;
  constructor() {
    super("Tempo is still working on your last message. Try again in a moment.");
    this.name = "BusyError";
  }
}

/** Append-only: new rows get the next seqs; nothing earlier is ever touched. Returns the new message ids. */
export async function appendMessages(ctx: Ctx, conversationId: string, rows: MessageRow[], now: Date, title?: string): Promise<string[]> {
  const ids = rows.map(() => uuidv7());
  try {
    await db.$transaction(async (tx) => {
      const last = await tx.assistantMessage.aggregate({ where: { userId: ctx.userId, conversationId }, _max: { seq: true } });
      let seq = last._max.seq ?? 0;
      await tx.assistantMessage.createMany({
        data: rows.map((r, i) => ({
          id: ids[i]!,
          userId: ctx.userId,
          conversationId,
          seq: ++seq,
          role: r.role,
          content: r.content as Prisma.InputJsonValue,
          displayText: r.displayText ?? null,
          inputTokens: r.usage ? totalInput(r.usage.call) : null,
          outputTokens: r.usage?.call.outputTokens ?? null,
          uncachedInputTokens: r.usage?.call.uncachedInputTokens ?? null,
          cacheReadTokens: r.usage?.call.cacheReadTokens ?? null,
          cacheWriteTokens: r.usage?.call.cacheWriteTokens ?? null,
          model: r.usage?.model ?? null,
          advisorUsage: r.usage && r.usage.advisor.length > 0 ? (r.usage.advisor as unknown as Prisma.InputJsonValue) : undefined,
        })),
      });
      await tx.assistantConversation.updateMany({
        where: { id: conversationId, userId: ctx.userId },
        data: { lastMessageAt: now, expiresAt: new Date(now.getTime() + CONVERSATION_RETENTION_MS) },
      });
      if (title) await tx.assistantConversation.updateMany({ where: { id: conversationId, userId: ctx.userId, title: null }, data: { title } });
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new BusyError();
    throw err;
  }
  return ids;
}
