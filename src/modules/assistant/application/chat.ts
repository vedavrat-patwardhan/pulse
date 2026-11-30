import { toFile } from "@anthropic-ai/sdk";
import type { BetaMessage, BetaMessageParam, MessageCreateParamsBase } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/errors";
import { formatMinute, todayIn } from "@/lib/time";
import {
  CONVERSATION_RETENTION_MS,
  EFFORT,
  FALLBACK_BETA,
  FILE_EXPIRES_IN_SECONDS,
  MAX_MESSAGE_CHARS,
  MAX_TOKENS,
  MAX_TOOL_ITERATIONS,
  TEMPO_MODEL,
} from "../domain/constants";
import { buildContextText } from "../domain/context";
import { validateImages, type ImageInput } from "../domain/images";
import { displayTextOf, replayAssistantContent, toApiMessages, type ApiMessage } from "../domain/replay";
import type { ChatEvent } from "../domain/sse";
import { SYSTEM_PROMPT } from "../domain/system-prompt";
import type { AnthropicLike } from "../infrastructure/anthropic-client";
import { listMessages } from "../infrastructure/assistant-repository";
import { nowMinute, planLines } from "./day-snapshot";
import { resolveConversation } from "./conversations";
import { consumeQuota } from "./quota";
import { apiTools } from "./tools/api-defs";
import { TOOL_BY_NAME } from "./tools/registry";

/** Tempo has no API key configured. The route answers 503 and the UI says so calmly. */
export class NotConfiguredError extends Error {
  readonly code = "NOT_CONFIGURED" as const;
  constructor() {
    super("Tempo isn't set up yet.");
    this.name = "NotConfiguredError";
  }
}

/** Two requests wrote to the same conversation at once. */
export class BusyError extends Error {
  readonly code = "BUSY" as const;
  constructor() {
    super("Tempo is still working on your last message. Try again in a moment.");
    this.name = "BusyError";
  }
}

export type ChatInput = { conversationId?: string; message: string; images?: ImageInput[] };
export type ChatDeps = { client: AnthropicLike | null; now?: () => Date };
export type PreparedChat = { conversationId: string; run(signal?: AbortSignal): AsyncGenerator<ChatEvent, void, void> };

type Row = { role: "user" | "assistant"; content: unknown; displayText?: string | null; inputTokens?: number; outputTokens?: number };

const jsonClone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Append-only: new rows get the next seqs; nothing earlier is ever touched. Returns the new message ids. */
async function appendMessages(ctx: Ctx, conversationId: string, rows: Row[], now: Date, title?: string): Promise<string[]> {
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
          inputTokens: r.inputTokens ?? null,
          outputTokens: r.outputTokens ?? null,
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

/** The exact request. System + tools are the cached prefix; nothing volatile is in them. */
export function buildRequest(messages: ApiMessage[]): MessageCreateParamsBase {
  return {
    model: TEMPO_MODEL,
    max_tokens: MAX_TOKENS,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    // Adaptive thinking is always on for this model: `thinking` is deliberately not sent.
    output_config: { effort: EFFORT },
    // Automatic breakpoint on the last block (the growing conversation) plus one explicit on the system prompt.
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    tools: apiTools(),
    tool_choice: { type: "auto" },
    messages: messages as unknown as BetaMessageParam[],
  };
}

const usageTokens = (m: BetaMessage) => ({
  inputTokens: (m.usage.input_tokens ?? 0) + (m.usage.cache_read_input_tokens ?? 0) + (m.usage.cache_creation_input_tokens ?? 0),
  outputTokens: m.usage.output_tokens ?? 0,
});

const weekdayOf = (now: Date, tz: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: tz }).format(now);

/** A friendly message for an API failure; only the HTTP status is looked at or logged. */
export function apiErrorMessage(err: unknown): string {
  const status = (err as { status?: number } | null)?.status;
  console.error("[tempo] model call failed:", status ?? (err instanceof Error ? err.name : "unknown"));
  if (status === 401 || status === 403) return "Tempo isn't set up yet.";
  if (status === 429 || status === 529 || status === 503) return "Tempo is busy right now. Try again in a moment.";
  return "Tempo couldn't answer that. Please try again.";
}

const LIMIT_TEXT = "I've reached my step limit for one message, so I stopped here. Tell me if you'd like me to carry on.";

/**
 * Validates and records the user's message (quota, images, conversation), then returns a generator that runs the
 * model/tool loop and yields events. Throws before streaming starts so the route can answer 4xx/5xx properly:
 * NotConfiguredError, ImageError, QuotaError, BusyError.
 */
export async function prepareChat(ctx: Ctx, input: ChatInput, deps: ChatDeps): Promise<PreparedChat> {
  const now = (deps.now ?? (() => new Date()))();
  const text = input.message.trim();
  if (text.length > MAX_MESSAGE_CHARS) throw new RangeError("message too long");
  const images = validateImages(input.images);
  if (text.length === 0 && images.length === 0) throw new RangeError("empty message");
  const client = deps.client;
  if (!client) throw new NotConfiguredError();

  await consumeQuota(ctx, { images: images.length, now });
  const conv = await resolveConversation(ctx, input.conversationId, now);
  const today = todayIn(ctx.tz, now);

  // Photos go to the Files API; only the file id is stored in history, never the pixels.
  const uploaded: Array<{ fileId: string; mediaType: string; bytes: number }> = [];
  try {
    for (const [i, img] of images.entries()) {
      const ext = img.mediaType === "image/png" ? "png" : img.mediaType === "image/webp" ? "webp" : "jpg";
      const file = await toFile(img.bytes, `photo-${i + 1}.${ext}`, { type: img.mediaType });
      const meta = await client.files.upload({ file, expires_in_seconds: FILE_EXPIRES_IN_SECONDS });
      uploaded.push({ fileId: meta.id, mediaType: img.mediaType, bytes: img.bytes.length });
    }
  } catch (err) {
    await Promise.allSettled(uploaded.map((u) => client.files.delete(u.fileId)));
    throw Object.assign(new Error("Couldn't upload the photo."), { status: (err as { status?: number })?.status });
  }
  if (uploaded.length > 0) {
    await db.assistantFile.createMany({
      data: uploaded.map((u) => ({ id: uuidv7(), userId: ctx.userId, conversationId: conv.id, anthropicFileId: u.fileId, mediaType: u.mediaType, bytes: u.bytes })),
    });
  }

  const context = buildContextText({
    today,
    weekday: weekdayOf(now, ctx.tz),
    localTime: formatMinute(nowMinute(now, today, ctx.tz)),
    tz: ctx.tz,
    planLines: await planLines(ctx, today),
    carriedSummary: conv.carriedSummary,
  });
  const userContent = [
    ...uploaded.map((u) => ({ type: "image", source: { type: "file", file_id: u.fileId } })),
    { type: "text", text: context },
    { type: "text", text: text || "Here's a photo of my meal." },
  ];
  const history = (await listMessages(ctx.userId, conv.id)).map((r) => ({ role: r.role, content: r.content }));
  await appendMessages(ctx, conv.id, [{ role: "user", content: userContent, displayText: text }], now, (text || "Photo").slice(0, 60));

  const messages: ApiMessage[] = [...toApiMessages(history), { role: "user", content: userContent }];

  async function* run(signal?: AbortSignal): AsyncGenerator<ChatEvent, void, void> {
    try {
      let rounds = 0;
      while (true) {
        const stream = client!.beta.messages.stream(buildRequest(messages), { signal });
        const names = new Map<string, string>();
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
            yield { type: "text", delta: ev.delta.text };
          } else if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") {
            const tool = TOOL_BY_NAME.get(ev.content_block.name);
            names.set(ev.content_block.id, ev.content_block.name);
            yield { type: "tool_start", id: ev.content_block.id, name: ev.content_block.name, label: tool?.label ?? "Working" };
          }
        }
        const message = await stream.finalMessage();
        const content = jsonClone(message.content) as unknown[];
        const toolUses = message.content.filter((b) => b.type === "tool_use");

        // A refused or cut-off turn is never stored (a half tool call would break the history) or run.
        if (message.stop_reason === "refusal" || (message.stop_reason === "max_tokens" && toolUses.length > 0)) {
          yield {
            type: "error",
            message: message.stop_reason === "refusal" ? "I can't help with that one." : "That was too much for one go. Could you ask for a smaller step?",
          };
          return;
        }

        if (message.stop_reason !== "tool_use" || toolUses.length === 0) {
          const [id] = await appendMessages(ctx, conv.id, [{ role: "assistant", content, displayText: displayTextOf(content), ...usageTokens(message) }], new Date());
          yield { type: "done", conversationId: conv.id, messageId: id! };
          return;
        }

        const results: unknown[] = [];
        for (const use of toolUses) {
          const tool = TOOL_BY_NAME.get(use.name);
          const outcome = tool
            ? await tool.execute(use.input, { ctx, conversationId: conv.id, now: new Date() })
            : { ok: false, result: { error: "Unknown tool." }, summary: "Unknown tool", actionId: undefined };
          const body = JSON.stringify(outcome.result);
          results.push({ type: "tool_result", tool_use_id: use.id, content: body.length > 20_000 ? `${body.slice(0, 20_000)}...` : body, ...(outcome.ok ? {} : { is_error: true }) });
          yield { type: "tool_end", id: use.id, name: use.name, ok: outcome.ok, summary: outcome.summary, ...(outcome.actionId ? { actionId: outcome.actionId } : {}) };
        }
        await appendMessages(
          ctx,
          conv.id,
          [
            { role: "assistant", content, displayText: displayTextOf(content), ...usageTokens(message) },
            { role: "user", content: results },
          ],
          new Date(),
        );
        messages.push({ role: "assistant", content: replayAssistantContent(content) }, { role: "user", content: results });

        rounds += 1;
        if (rounds >= MAX_TOOL_ITERATIONS) {
          const limit = [{ type: "text", text: LIMIT_TEXT }];
          const [id] = await appendMessages(ctx, conv.id, [{ role: "assistant", content: limit, displayText: LIMIT_TEXT }], new Date());
          yield { type: "text", delta: LIMIT_TEXT };
          yield { type: "done", conversationId: conv.id, messageId: id! };
          return;
        }
      }
    } catch (err) {
      if (signal?.aborted) return; // the client left; whatever was saved stays valid
      yield { type: "error", message: err instanceof BusyError ? err.message : apiErrorMessage(err) };
    }
  }

  return { conversationId: conv.id, run };
}
