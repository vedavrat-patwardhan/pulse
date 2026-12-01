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
  ADVISOR_BETA,
  ADVISOR_MAX_TOKENS,
  ADVISOR_MAX_USES,
  FALLBACK_BETA,
  FILE_EXPIRES_IN_SECONDS,
  MAX_MESSAGE_CHARS,
  MAX_TOKENS,
  MAX_TOOL_ITERATIONS,
  MODEL_OPUS,
} from "../domain/constants";
import { buildContextText, undoneLines } from "../domain/context";
import { parseHHMM } from "../domain/hhmm";
import { validateImages, type ImageInput } from "../domain/images";
import { addUsage, callCost, totalInput, ZERO_USAGE, type AdvisorCall, type CallUsage } from "../domain/pricing";
import { allowedToolNames, routeTurn, SONNET_ROUTE, type Route } from "../domain/model-router";
import { displayTextOf, isToolResultMessage, recentToolNames, replayAssistantContent, summaryRow, toApiMessages, type ApiMessage } from "../domain/replay";
import type { ChatEvent, TurnUsage } from "../domain/sse";
import { SYSTEM_PROMPT } from "../domain/system-prompt";
import { callTimeoutMs, canStartModelCall, composeEmptyReplySummary, composeTruncatedSummary, DEFAULT_BUDGET, type ToolOutcomeLine, type TurnBudget } from "../domain/time-budget";
import type { AnthropicLike } from "../infrastructure/anthropic-client";
import { listMessages, listUndoneSince } from "../infrastructure/assistant-repository";
import { nowMinute, planLines, routineLines } from "./day-snapshot";
import { resolveConversation } from "./conversations";
import { consumeQuota } from "./quota";
import { apiToolsNamed } from "./tools/api-defs";
import { TOOL_BY_NAME, TOOLS, type ToolOutcome } from "./tools/registry";
import { logWaterInput } from "./tools/schemas";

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
/** `clock` (milliseconds) and `budget` exist so tests can play a slow turn without waiting. */
export type ChatDeps = { client: AnthropicLike | null; now?: () => Date; clock?: () => number; budget?: TurnBudget };
export type PreparedChat = { conversationId: string; run(signal?: AbortSignal): AsyncGenerator<ChatEvent, void, void> };

type Row = { role: "user" | "assistant"; content: unknown; displayText?: string | null; usage?: ModelUsage };

type ModelUsage = { call: CallUsage; model: string | null; advisor: AdvisorCall[] };

const jsonClone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function waterEntryKey(input: unknown, today: string): string | undefined {
  const parsed = logWaterInput.safeParse(input);
  if (!parsed.success) return undefined;
  const { amount_ml, date, time } = parsed.data;
  return JSON.stringify([date ?? today, time ? parseHHMM(time) : null, amount_ml]);
}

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

/**
 * The exact request. System + tools are the cached prefix; nothing volatile is in them. Both beta headers are
 * always sent: a stored history may hold advisor or fallback blocks even on a turn that uses neither. Haiku
 * gets no `fallbacks` (it has no server-side fallback) and no advisor; Sonnet gets both. History is passed
 * back unchanged whichever model wrote it: the API drops blocks a model cannot read.
 */
export function buildRequest(messages: ApiMessage[], route: Route = SONNET_ROUTE, allowed: ReadonlySet<string> = new Set(TOOLS.map((t) => t.name))): MessageCreateParamsBase {
  const tools = route.advisor
    ? [...apiToolsNamed(allowed), { type: "advisor_20260301" as const, name: "advisor" as const, model: MODEL_OPUS, max_uses: ADVISOR_MAX_USES, max_tokens: ADVISOR_MAX_TOKENS, caching: { type: "ephemeral" as const, ttl: "5m" as const } }]
    : apiToolsNamed(allowed);
  return {
    model: route.model,
    max_tokens: MAX_TOKENS,
    betas: [FALLBACK_BETA, ADVISOR_BETA],
    ...(route.fallbacks ? { fallbacks: "default" as const } : {}),
    // Adaptive thinking is on by default for these models: `thinking` is deliberately not sent (disabled is a 400 on Sonnet 5.5).
    output_config: { effort: route.effort },
    // Automatic breakpoint on the last block (the growing conversation) plus one explicit on the system prompt.
    cache_control: { type: "ephemeral" },
    system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    tools,
    tool_choice: { type: "auto" },
    messages: messages as unknown as BetaMessageParam[],
  };
}

/** The exact billing breakdown of one call, and the model that served it (a fallback may). */
const callUsage = (m: BetaMessage): ModelUsage => ({
  call: {
    uncachedInputTokens: m.usage.input_tokens ?? 0,
    cacheReadTokens: m.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: m.usage.cache_creation_input_tokens ?? 0,
    outputTokens: m.usage.output_tokens ?? 0,
  },
  model: typeof m.model === "string" ? m.model : null,
  // Advisor sub-inferences are reported per iteration and are billed at the advisor model's rates.
  advisor: (m.usage.iterations ?? []).flatMap((it) =>
    it.type === "advisor_message"
      ? [
          {
            model: String(it.model),
            uncachedInputTokens: it.input_tokens ?? 0,
            cacheReadTokens: it.cache_read_input_tokens ?? 0,
            cacheWriteTokens: it.cache_creation_input_tokens ?? 0,
            outputTokens: it.output_tokens ?? 0,
          },
        ]
      : [],
  ),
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
  const clock = deps.clock ?? Date.now;
  const budget = deps.budget ?? DEFAULT_BUDGET;
  const startedAt = clock();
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

  const stored = await listMessages(ctx.userId, conv.id);
  const history = stored.map((r) => ({ role: r.role, content: r.content }));
  // What the user undid outside the chat since their previous message, so the model treats it as intentional.
  const prevUser = [...stored].reverse().find((r) => r.role === "user" && !isToolResultMessage(r.content));
  const undone = prevUser ? await listUndoneSince(ctx.userId, conv.id, prevUser.createdAt) : [];
  const [plan, routines] = await Promise.all([planLines(ctx, today), routineLines(ctx)]);
  const context = buildContextText({
    today,
    weekday: weekdayOf(now, ctx.tz),
    localTime: formatMinute(nowMinute(now, today, ctx.tz)),
    tz: ctx.tz,
    planLines: plan,
    routineLines: routines,
    undoneLines: undoneLines(undone.flatMap((a) => (a.undoneAt ? [{ summary: a.summary, undoneAt: a.undoneAt }] : [])), now),
    carriedSummary: conv.carriedSummary,
  });
  const userContent = [
    ...uploaded.map((u) => ({ type: "image", source: { type: "file", file_id: u.fileId } })),
    { type: "text", text: context },
    { type: "text", text: text || "Here's a photo of my meal." },
  ];
  await appendMessages(ctx, conv.id, [{ role: "user", content: userContent, displayText: text }], now, (text || "Photo").slice(0, 60));

  const recent = recentToolNames(history);
  const route = routeTurn({ message: text, hasImages: images.length > 0, recentToolNames: recent });
  const allowed = allowedToolNames(route, { message: text, recentToolNames: recent }, TOOLS.map((t) => t.name));
  // After a turn that ran out of time the history ends on tool results; this message then joins that user turn.
  const messages: ApiMessage[] = toApiMessages([...history, { role: "user", content: userContent }]);

  async function* run(signal?: AbortSignal): AsyncGenerator<ChatEvent, void, void> {
    const elapsed = () => clock() - startedAt;
    const outcomes: ToolOutcomeLine[] = [];
    const loggedWater = new Map<string, ToolOutcome>();
    let lastRole: "user" | "assistant" = "user";
    let turn: CallUsage = ZERO_USAGE;
    let calls = 0;
    let costUsd: number | null = 0;
    const addCall = (u: ModelUsage) => {
      turn = u.advisor.reduce<CallUsage>((acc, a) => addUsage(acc, a), addUsage(turn, u.call));
      calls += 1;
      const c = callCost(u.call, u.model, u.advisor);
      costUsd = costUsd === null || c === null ? null : costUsd + c;
    };
    const doneEvent = (messageId: string, truncated?: boolean): ChatEvent => {
      const usage: TurnUsage = { calls, inputTokens: totalInput(turn), ...turn };
      return { type: "done", conversationId: conv.id, messageId, usage, costUsd, ...(truncated ? { truncated: true } : {}) };
    };
    /** Out of time: finish with a reply built from what the tools reported, and keep the stored history valid. */
    async function* truncate(pending: Iterable<[string, string]>, partialText: boolean): AsyncGenerator<ChatEvent, void, void> {
      for (const [id, name] of pending) yield { type: "tool_end", id, name, ok: false, summary: "Stopped: out of time" };
      const reply = composeTruncatedSummary(outcomes);
      const [id] = await appendMessages(ctx, conv.id, [summaryRow(lastRole, reply)], new Date());
      yield { type: "text", delta: partialText ? `\n\n${reply}` : reply };
      yield doneEvent(id!, true);
    }

    try {
      let rounds = 0;
      while (true) {
        if (!canStartModelCall(elapsed(), budget)) {
          yield* truncate([], false);
          return;
        }
        // One call may run until the turn is 22 s old, then it is aborted cleanly.
        const call = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          call.abort();
        }, callTimeoutMs(elapsed(), budget));
        const onClientAbort = () => call.abort();
        signal?.addEventListener("abort", onClientAbort, { once: true });
        const names = new Map<string, string>();
        let streamed = false;
        let message: BetaMessage;
        try {
          const stream = client!.beta.messages.stream(buildRequest(messages, route, allowed), { signal: call.signal });
          for await (const ev of stream) {
            if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") {
              streamed = true;
              yield { type: "text", delta: ev.delta.text };
            } else if (ev.type === "content_block_start" && ev.content_block.type === "server_tool_use" && ev.content_block.name === "advisor") {
              names.set(ev.content_block.id, "advisor");
              yield { type: "tool_start", id: ev.content_block.id, name: "advisor", label: "Planning with Opus" };
            } else if (ev.type === "content_block_start" && ev.content_block.type === "advisor_tool_result") {
              names.delete(ev.content_block.tool_use_id);
              yield { type: "tool_end", id: ev.content_block.tool_use_id, name: "advisor", ok: true, summary: "Consulted Opus" };
            } else if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") {
              const tool = TOOL_BY_NAME.get(ev.content_block.name);
              names.set(ev.content_block.id, ev.content_block.name);
              yield { type: "tool_start", id: ev.content_block.id, name: ev.content_block.name, label: tool?.label ?? "Working" };
            }
          }
          message = await stream.finalMessage();
        } catch (err) {
          if (timedOut && !signal?.aborted) {
            yield* truncate(names, streamed);
            return;
          }
          throw err;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener("abort", onClientAbort);
        }
        const usage = callUsage(message);
        addCall(usage);
        const content = jsonClone(message.content) as unknown[];
        const toolUses = message.content.filter((b) => b.type === "tool_use");

        // A refused or cut-off turn is never stored (a half tool call would break the history) or run.
        if (message.stop_reason === "refusal" || message.stop_reason === "pause_turn" || (message.stop_reason === "max_tokens" && toolUses.length > 0)) {
          yield {
            type: "error",
            message: message.stop_reason === "refusal" ? "I can't help with that one." : "That was too much for one go. Could you ask for a smaller step?",
          };
          return;
        }

        if (message.stop_reason !== "tool_use" || toolUses.length === 0) {
          // A turn that ends with no text is never stored as an assistant message (the API rejects empty content in history):
          // the reply is composed from the tool summaries and kept as display-only metadata, with this call's usage.
          if (displayTextOf(content).trim() === "") {
            const reply = composeEmptyReplySummary(outcomes);
            const [emptyId] = await appendMessages(ctx, conv.id, [{ ...summaryRow(lastRole, reply), usage }], new Date());
            yield { type: "text", delta: reply };
            yield doneEvent(emptyId!);
            return;
          }
          const [id] = await appendMessages(ctx, conv.id, [{ role: "assistant", content, displayText: displayTextOf(content), usage }], new Date());
          yield doneEvent(id!);
          return;
        }

        const results: unknown[] = [];
        for (const use of toolUses) {
          const tool = allowed.has(use.name) ? TOOL_BY_NAME.get(use.name) : undefined;
          const key = tool?.name === "log_water" ? waterEntryKey(use.input, today) : undefined;
          const previous = key ? loggedWater.get(key) : undefined;
          const outcome = previous
            ? { ok: true, result: { alreadyLogged: true, entry: previous.result }, summary: "Water entry already logged", actionId: undefined }
            : await tool?.execute(use.input, { ctx, conversationId: conv.id, now: new Date() })
              ?? { ok: false, result: { error: "Unknown tool." }, summary: "Unknown tool", actionId: undefined };
          if (key && outcome.actionId) loggedWater.set(key, outcome);
          const body = JSON.stringify(outcome.result);
          results.push({ type: "tool_result", tool_use_id: use.id, content: body.length > 20_000 ? `${body.slice(0, 20_000)}...` : body, ...(outcome.ok ? {} : { is_error: true }) });
          outcomes.push({ ok: outcome.ok, summary: outcome.summary, changed: Boolean(outcome.actionId) });
          yield { type: "tool_end", id: use.id, name: use.name, ok: outcome.ok, summary: outcome.summary, ...(outcome.actionId ? { actionId: outcome.actionId } : {}) };
        }
        await appendMessages(
          ctx,
          conv.id,
          [
            { role: "assistant", content, displayText: displayTextOf(content), usage },
            { role: "user", content: results },
          ],
          new Date(),
        );
        lastRole = "user";
        messages.push({ role: "assistant", content: replayAssistantContent(content) }, { role: "user", content: results });

        rounds += 1;
        if (rounds >= MAX_TOOL_ITERATIONS) {
          const limit = [{ type: "text", text: LIMIT_TEXT }];
          const [id] = await appendMessages(ctx, conv.id, [{ role: "assistant", content: limit, displayText: LIMIT_TEXT }], new Date());
          yield { type: "text", delta: LIMIT_TEXT };
          yield doneEvent(id!);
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
