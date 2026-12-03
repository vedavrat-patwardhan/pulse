import { uuidv7 } from "uuidv7";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import {
  CONVERSATION_IDLE_MS,
  CONVERSATION_RETENTION_MS,
  MAX_CONVERSATION_MESSAGES,
  UNDO_WINDOW_MS,
} from "../domain/constants";
import { summarizeForCarryOver } from "../domain/context";
import { countImages, displayTextOf, isToolResultMessage } from "../domain/replay";
import { parseUndo, undoDeadline } from "../domain/undo";
import {
  countMessages,
  createConversation,
  deleteConversations,
  findConversation,
  findExpiredConversations,
  findLatestConversation,
  listActions,
  listMessages,
} from "../infrastructure/assistant-repository";
import type { AnthropicLike } from "../infrastructure/anthropic-client";

export type Resolved = { id: string; carriedSummary: string | null; created: boolean };

/**
 * The conversation a new message belongs to: the one the client named, else the latest, as long as it is
 * recent (12 h), unexpired and not too long (40 messages). Otherwise a new one starts; when the old one was
 * simply long, a short local summary of it is carried over (built from displayText, never by editing messages).
 */
export async function resolveConversation(ctx: Ctx, requestedId: string | undefined, now: Date): Promise<Resolved> {
  const candidate = requestedId ? await findConversation(ctx.userId, requestedId) : await findLatestConversation(ctx.userId);
  if (candidate) {
    const fresh = now.getTime() - candidate.lastMessageAt.getTime() < CONVERSATION_IDLE_MS && candidate.expiresAt.getTime() > now.getTime();
    if (fresh) {
      const count = await countMessages(ctx.userId, candidate.id);
      if (count < MAX_CONVERSATION_MESSAGES) return { id: candidate.id, carriedSummary: null, created: false };
      const rows = await listMessages(ctx.userId, candidate.id);
      const summary = summarizeForCarryOver(rows.map((r) => ({ role: r.role, displayText: r.displayText })));
      return { id: await startConversation(ctx, now), carriedSummary: summary, created: true };
    }
  }
  return { id: await startConversation(ctx, now), carriedSummary: null, created: true };
}

export async function startConversation(ctx: Ctx, now: Date): Promise<string> {
  const id = uuidv7();
  await createConversation({ id, userId: ctx.userId, lastMessageAt: now, expiresAt: new Date(now.getTime() + CONVERSATION_RETENTION_MS) });
  return id;
}

export type DisplayItem =
  | { kind: "user"; id: string; text: string; images: number }
  | { kind: "assistant"; id: string; text: string }
  | { kind: "action"; id: string; tool: string; summary: string; undone: boolean; undoUntil: string | null };

/** What the UI shows for the user's latest recent conversation (never raw content blocks, file ids or undo payloads). */
export async function getLatestConversation(ctx: Ctx, now: Date = new Date()): Promise<{ conversationId: string | null; items: DisplayItem[] }> {
  const conv = await findLatestConversation(ctx.userId);
  if (!conv || conv.expiresAt.getTime() <= now.getTime() || now.getTime() - conv.lastMessageAt.getTime() >= CONVERSATION_IDLE_MS) {
    return { conversationId: null, items: [] };
  }
  return getConversationTranscript(ctx, conv.id, now);
}

export async function listConversationHistory(ctx: Ctx, now = new Date()) {
  const conversations = await db.assistantConversation.findMany({
    where: { userId: ctx.userId, expiresAt: { gt: now }, messages: { some: { userId: ctx.userId } } },
    orderBy: [{ lastMessageAt: "desc" }, { id: "desc" }], take: 40,
    select: { id: true, title: true, lastMessageAt: true },
  });
  return conversations.map((item) => ({ ...item, lastMessageAt: item.lastMessageAt.toISOString() }));
}

export async function getConversationTranscript(ctx: Ctx, id: string, now = new Date()) {
  const conv = await findConversation(ctx.userId, id);
  if (!conv || conv.expiresAt <= now) return { conversationId: null, items: [] as DisplayItem[] };
  const [messages, actions] = await Promise.all([listMessages(ctx.userId, conv.id), listActions(ctx.userId, conv.id)]);
  const shown: Array<{ at: number; item: DisplayItem }> = [];
  for (const m of messages) {
    if (m.role === "user") {
      if (isToolResultMessage(m.content)) continue;
      shown.push({ at: m.createdAt.getTime(), item: { kind: "user", id: m.id, text: m.displayText ?? "", images: countImages(m.content) } });
    } else {
      const text = (m.displayText ?? displayTextOf(m.content)).trim();
      if (text) shown.push({ at: m.createdAt.getTime(), item: { kind: "assistant", id: m.id, text } });
    }
  }
  // A tool round's message is saved after its action, so the receipt goes right after the first assistant message that follows it.
  const items: DisplayItem[] = shown.map((s) => s.item);
  for (const a of [...actions].reverse()) {
    const idx = shown.findIndex((s) => s.item.kind === "assistant" && s.at >= a.createdAt.getTime());
    const deadline = undoDeadline(a.createdAt, UNDO_WINDOW_MS);
    const item: DisplayItem = {
      kind: "action",
      id: a.id,
      tool: a.tool,
      summary: a.summary,
      undone: a.undoneAt !== null,
      undoUntil: a.undoneAt === null && parseUndo(a.undo) && deadline.getTime() > now.getTime() ? deadline.toISOString() : null,
    };
    items.splice(idx < 0 ? items.length : idx + 1, 0, item);
  }
  return { conversationId: conv.id, items };
}

export type PurgeResult = { conversations: number; files: number; skipped: number };

/**
 * Deletes conversations past their expiry (and, through the cascade, their messages, actions and file rows) and
 * the Anthropic files they referenced. Called opportunistically from the chat route (1% of requests) and can also
 * be called from the reminders cron. A conversation whose file could not be deleted is kept for the next run.
 */
export async function purgeExpiredConversations(client: AnthropicLike | null, now: Date = new Date(), batch = 50): Promise<PurgeResult> {
  const expired = await findExpiredConversations(now, batch);
  const result: PurgeResult = { conversations: 0, files: 0, skipped: 0 };
  const deletable: string[] = [];
  for (const conv of expired) {
    let ok = true;
    for (const file of conv.files) {
      if (!client) {
        ok = false;
        break;
      }
      try {
        await client.files.delete(file.anthropicFileId);
        result.files += 1;
      } catch (err) {
        if ((err as { status?: number }).status !== 404) ok = false;
      }
    }
    if (ok) deletable.push(conv.id);
    else result.skipped += 1;
  }
  if (deletable.length > 0) result.conversations = (await deleteConversations(deletable)).count;
  return result;
}
