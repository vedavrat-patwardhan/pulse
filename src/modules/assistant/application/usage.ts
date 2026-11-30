import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { localDayBounds, todayIn } from "@/lib/time";
import { DAILY_IMAGE_LIMIT, DAILY_MESSAGE_LIMIT } from "../domain/constants";
import type { AdvisorCall } from "../domain/pricing";
import { isToolResultMessage } from "../domain/replay";
import { aggregateUsage, type UsageReport, type UsageRow } from "../domain/usage";
import { countWindow } from "../infrastructure/assistant-repository";

const MAX_ROWS = 6000;

const toolNamesOf = (content: unknown): string[] =>
  Array.isArray(content) ? content.flatMap((b: { type?: unknown; name?: unknown }) => (b && b.type === "tool_use" && typeof b.name === "string" ? [b.name] : [])) : [];

const advisorOf = (value: unknown): AdvisorCall[] =>
  Array.isArray(value)
    ? value.filter((a): a is AdvisorCall => typeof a === "object" && a !== null && typeof (a as AdvisorCall).outputTokens === "number")
    : [];

/**
 * Model usage and estimated cost per local day and per chat turn for `from`..`to` (inclusive local dates).
 * Rows written before the token breakdown existed are priced as all-uncached input and flagged `estimate`.
 */
export async function getUsage(ctx: Ctx, p: { from: string; to: string }): Promise<UsageReport> {
  const range = { gte: localDayBounds(p.from, ctx.tz).start, lt: localDayBounds(p.to, ctx.tz).end };
  const messages = await db.assistantMessage.findMany({
    where: { userId: ctx.userId, createdAt: range },
    orderBy: { createdAt: "asc" },
    take: MAX_ROWS,
    select: {
      conversationId: true,
      seq: true,
      role: true,
      createdAt: true,
      displayText: true,
      content: true,
      inputTokens: true,
      outputTokens: true,
      uncachedInputTokens: true,
      cacheReadTokens: true,
      cacheWriteTokens: true,
      model: true,
      advisorUsage: true,
    },
  });
  const rows: UsageRow[] = [];
  for (const m of messages) {
    if (m.role === "user") {
      if (!isToolResultMessage(m.content)) rows.push({ kind: "prompt", conversationId: m.conversationId, seq: m.seq, createdAt: m.createdAt, prompt: m.displayText ?? "" });
    } else if (m.inputTokens !== null) {
      rows.push({
        kind: "call",
        conversationId: m.conversationId,
        seq: m.seq,
        createdAt: m.createdAt,
        toolNames: toolNamesOf(m.content),
        inputTokens: m.inputTokens,
        outputTokens: m.outputTokens ?? 0,
        uncachedInputTokens: m.uncachedInputTokens,
        cacheReadTokens: m.cacheReadTokens,
        cacheWriteTokens: m.cacheWriteTokens,
        model: m.model,
        advisor: advisorOf(m.advisorUsage),
      });
    }
  }
  return aggregateUsage(rows, { dayOf: (d) => todayIn(ctx.tz, d) });
}

export type QuotaStatus = { messages: { used: number; limit: number; remaining: number }; images: { used: number; limit: number; remaining: number } };

/** Today's message and photo counts against the daily limits. */
export async function getQuotaStatus(ctx: Ctx, now: Date = new Date()): Promise<QuotaStatus> {
  const { start } = localDayBounds(todayIn(ctx.tz, now), ctx.tz);
  const [messages, images] = await Promise.all([countWindow(`tempo:messages:${ctx.userId}`, start), countWindow(`tempo:images:${ctx.userId}`, start)]);
  const of = (used: number, limit: number) => ({ used, limit, remaining: Math.max(0, limit - used) });
  return { messages: of(messages, DAILY_MESSAGE_LIMIT), images: of(images, DAILY_IMAGE_LIMIT) };
}
