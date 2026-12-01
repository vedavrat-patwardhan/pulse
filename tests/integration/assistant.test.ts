import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping Tempo tests: DATABASE_URL is not set.");

// A scripted stand-in for the Anthropic client: each call to stream() plays the next scripted turn.
type Block = Record<string, unknown>;
type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; iterations?: unknown[] };
// `elapse` runs when the call starts (it moves the injected clock: a slow model); `hang` never answers until aborted.
type Turn = { content: Block[]; stop_reason: "end_turn" | "tool_use"; usage?: Usage; model?: string; elapse?: () => void; hang?: boolean };

function scriptedClient(turns: Turn[]) {
  const requests: Array<Record<string, unknown>> = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        stream(params: Record<string, unknown>, options?: { signal?: AbortSignal }) {
          requests.push(JSON.parse(JSON.stringify(params)));
          const turn = turns[i++];
          if (!turn) throw new Error("script exhausted");
          turn.elapse?.();
          const message = {
            content: turn.content,
            stop_reason: turn.stop_reason,
            model: turn.model ?? "claude-sonnet-5-5",
            usage: turn.usage ?? { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
          };
          if (turn.hang) {
            return {
              async *[Symbol.asyncIterator]() {
                await new Promise((_, reject) => options?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
              },
              finalMessage: () => new Promise(() => undefined),
              abort() {},
            };
          }
          return {
            async *[Symbol.asyncIterator]() {
              for (const [index, block] of turn.content.entries()) {
                if (block.type === "text") {
                  yield { type: "content_block_start", index, content_block: { type: "text", text: "" } };
                  yield { type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } };
                } else if (block.type === "tool_use") {
                  yield { type: "content_block_start", index, content_block: { type: "tool_use", id: block.id, name: block.name, input: {} } };
                }
              }
            },
            finalMessage: async () => message,
            abort() {},
          };
        },
      },
    },
    files: { upload: async () => ({ id: `file_${randomUUID()}` }), delete: async () => ({}) },
  };
  return { client: client as never, requests };
}

const toolUse = (name: string, input: unknown, id = `toolu_${randomUUID().slice(0, 8)}`): Block => ({ type: "tool_use", id, name, input });
const thinking: Block = { type: "thinking", thinking: "", signature: "sig-abc" };
const say = (text: string): Block => ({ type: "text", text, citations: null });

describe.skipIf(!hasDb)("Tempo", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  let assistant: typeof import("@/modules/assistant");
  let chat: typeof import("@/modules/assistant/application/chat");
  let repo: typeof import("@/modules/assistant/infrastructure/assistant-repository");
  let routine: typeof import("@/modules/routine");
  let day: typeof import("@/modules/day");
  let nutrition: typeof import("@/modules/nutrition");
  let timeLib: typeof import("@/lib/time");
  let localDate: typeof import("@/lib/local-date");
  let errors: typeof import("@/lib/errors");
  let today: string;

  async function turn(ctx: typeof A, message: string, turns: Turn[], conversationId?: string, deps: { clock?: () => number; budget?: { startDeadlineMs: number; abortMs: number } } = {}) {
    const { client, requests } = scriptedClient(turns);
    const prepared = await chat.prepareChat(ctx, { message, conversationId }, { client, ...deps });
    const events = [];
    for await (const e of prepared.run()) events.push(e);
    return { events, requests, conversationId: prepared.conversationId };
  }

  beforeAll(async () => {
    t = await createTestUsers(2);
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    assistant = await import("@/modules/assistant");
    chat = await import("@/modules/assistant/application/chat");
    repo = await import("@/modules/assistant/infrastructure/assistant-repository");
    routine = await import("@/modules/routine");
    day = await import("@/modules/day");
    nutrition = await import("@/modules/nutrition");
    timeLib = await import("@/lib/time");
    localDate = await import("@/lib/local-date");
    errors = await import("@/lib/errors");
    today = timeLib.todayIn(A.tz);
    for (const ctx of [A, B]) await routine.createDefaultTemplates(ctx);
    for (const ctx of [A, B]) for (let k = 0; k < 4; k++) await day.getOrCreateDailyPlan(ctx, localDate.addDays(today, k));
  }, 120_000);
  afterAll(async () => {
    await t?.cleanup();
  });

  /** Conversations idle for more than 12 h are not continued, so the next message starts a new one. */
  const freshConversation = () => t.db.assistantConversation.updateMany({ where: { userId: A.userId }, data: { lastMessageAt: new Date(Date.now() - 13 * 3_600_000) } });

  const snackItems = (userId: string) => t.db.routineItem.findMany({ where: { userId, title: "Snack", startMinute: 960 } });
  const snackActivities = (userId: string) =>
    t.db.plannedActivity.findMany({ where: { userId, title: "Snack", plannedStartMinute: 960, dailyPlan: { localDate: { gte: localDate.toDbDate(today) } } }, include: { dailyPlan: true } });

  it("removes the 4 PM snack from every template and upcoming not-started activity, keeps completed ones, and undo restores", async () => {
    const before = await snackActivities(A.userId);
    expect(before.length).toBeGreaterThanOrEqual(4);
    const keep = before.find((a) => a.dailyPlan.localDate.getTime() === localDate.toDbDate(today).getTime())!;
    await t.db.plannedActivity.update({ where: { id: keep.id }, data: { status: "completed", actualStartAt: new Date(), actualEndAt: new Date() } });
    const itemsBefore = (await snackItems(A.userId)).filter((i) => !i.deletedAt);
    expect(itemsBefore.length).toBeGreaterThanOrEqual(2);

    const { events } = await turn(A, "I don't want snacks at 4 PM, dinner stays 5:45", [
      { stop_reason: "tool_use", content: [thinking, toolUse("remove_routine_items", { title: "Snack", start: "16:00" })] },
      { stop_reason: "end_turn", content: [say("Done. Removed the 4 PM snack.")] },
    ]);
    const end = events.find((e) => e.type === "tool_end");
    expect(end).toMatchObject({ type: "tool_end", name: "remove_routine_items", ok: true });
    const actionId = (end as { actionId?: string }).actionId!;
    expect(events.at(-1)).toMatchObject({ type: "done" });

    expect((await snackItems(A.userId)).every((i) => i.deletedAt)).toBe(true);
    const acts = await snackActivities(A.userId);
    for (const a of acts) expect(Boolean(a.deletedAt), a.id).toBe(a.id !== keep.id);
    const action = await t.db.assistantAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(action.summary).toMatch(/^Removed Snack \(16:00\) from \d+ routines? and \d+ upcoming days?$/);

    // another user's items were never touched
    expect((await snackItems(B.userId)).every((i) => !i.deletedAt)).toBe(true);
    // another user can't undo it: not found
    await expect(assistant.undoAction(B, actionId)).rejects.toBeInstanceOf(errors.NotFoundError);

    const undone = await assistant.undoAction(A, actionId);
    expect(undone.alreadyUndone).toBe(false);
    expect((await snackItems(A.userId)).every((i) => !i.deletedAt)).toBe(true);
    for (const a of await snackActivities(A.userId)) expect(a.deletedAt).toBeNull();
    expect((await assistant.undoAction(A, actionId)).alreadyUndone).toBe(true);
  }, 60_000);

  it("refuses to undo when a restored row changed since", async () => {
    const [item] = (await snackItems(A.userId)).filter((i) => !i.deletedAt);
    const { events } = await turn(A, "remove snack", [
      { stop_reason: "tool_use", content: [toolUse("remove_routine_items", { title: "Snack", start: "16:00", template_id: item!.templateId })] },
      { stop_reason: "end_turn", content: [say("Removed.")] },
    ]);
    const actionId = (events.find((e) => e.type === "tool_end") as { actionId: string }).actionId;
    // the user edits the same (deleted) row elsewhere
    await t.db.routineItem.update({ where: { id: item!.id }, data: { version: { increment: 1 } } });
    await expect(assistant.undoAction(A, actionId)).rejects.toBeInstanceOf(assistant.UndoRefusedError);
    const action = await t.db.assistantAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(action.undoneAt).toBeNull(); // the claim rolled back with the refusal
    await t.db.routineItem.update({ where: { id: item!.id }, data: { deletedAt: null } });
  }, 60_000);

  it("logs 2 rotis and aloo sabzi to lunch as estimates", async () => {
    const roti = await nutrition.createCustomFood(A, { id: randomUUID(), name: "Test roti", basis: "per_piece", kcal: 110, proteinG: 3.5, carbsG: 20, fatG: 2, gramsPerPiece: 40, dataQuality: "estimate" });
    const { events } = await turn(A, "Log 2 rotis and aloo sabzi for lunch", [
      {
        stop_reason: "tool_use",
        content: [
          toolUse("log_meal", {
            meal_type: "lunch",
            foods: [{ food_id: roti.id, quantity: 2, unit: "piece" }],
            custom_items: [{ name: "Aloo sabzi", kcal: 180, protein_g: 3, carbs_g: 22, fat_g: 9 }],
          }),
        ],
      },
      { stop_reason: "end_turn", content: [say("Logged lunch: ≈ 400 kcal.")] },
    ]);
    const end = events.find((e) => e.type === "tool_end") as { ok: boolean; summary: string; actionId: string };
    expect(end.ok).toBe(true);
    expect(end.summary).toMatch(/^Logged lunch: 2 items, ≈400 kcal, ≈10 g protein$/);
    const entries = await t.db.mealEntry.findMany({ where: { userId: A.userId, meal: { type: "lunch", localDate: localDate.toDbDate(today) } }, orderBy: { loggedAt: "asc" } });
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => e.isEstimate)).toBe(true);
    expect(entries.map((e) => Math.round(e.kcal)).sort()).toEqual([180, 220]);

    await assistant.undoAction(A, end.actionId);
    expect(await t.db.mealEntry.count({ where: { userId: A.userId, deletedAt: null, meal: { type: "lunch" } } })).toBe(0);
  }, 60_000);

  it("logs distinct water entries once when the model repeats a call in the same turn", async () => {
    const amount = 247;
    const { events } = await turn(A, "Yesterday I drank 247 ml of water at 6:10 and 9:30", [
      { stop_reason: "tool_use", content: [
        toolUse("log_water", { amount_ml: amount, date: localDate.addDays(today, -1), time: "06:10" }),
        toolUse("log_water", { amount_ml: amount, date: localDate.addDays(today, -1), time: "6:10" }),
      ] },
      { stop_reason: "tool_use", content: [toolUse("log_water", { amount_ml: amount, date: localDate.addDays(today, -1), time: "09:30" })] },
      { stop_reason: "end_turn", content: [say("Logged both drinks.")] },
    ]);
    expect(events.filter((e) => e.type === "tool_end" && e.actionId)).toHaveLength(2);
    const yesterday = localDate.addDays(today, -1);
    const rows = (await nutrition.getWaterLogs(A, yesterday)).filter((l) => l.amountMl === amount);
    expect(rows.map((l) => l.loggedAt)).toEqual([370, 570].map((min) => timeLib.plannedToInstant(yesterday, min, A.tz).toISOString()));
  }, 60_000);

  it("keeps history append-only and replays it byte-for-byte with the same cached prefix", async () => {
    // Conversations idle for more than 12 h are not continued: the next message starts a new one.
    await t.db.assistantConversation.updateMany({ where: { userId: A.userId }, data: { lastMessageAt: new Date(Date.now() - 13 * 3_600_000) } });
    const first = await turn(A, "How is my day looking?", [
      { stop_reason: "tool_use", content: [thinking, toolUse("get_today", {}, "toolu_fixed1")] },
      { stop_reason: "end_turn", content: [thinking, say("A calm day so far.")] },
    ]);
    const stored = await repo.listMessages(A.userId, first.conversationId);
    expect(stored.map((m) => m.seq)).toEqual(stored.map((_, i) => i + 1));
    expect(stored.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    expect(stored[1]!.content).toEqual([thinking, toolUse("get_today", {}, "toolu_fixed1")]);
    expect(stored[3]!.displayText).toBe("A calm day so far.");

    const second = await turn(A, "Thanks", [{ stop_reason: "end_turn", content: [say("Anytime.")] }], first.conversationId);
    const sent = second.requests[0]!.messages as Array<{ role: string; content: unknown }>;
    expect(sent.slice(0, 4).map((m) => m.content)).toEqual(stored.map((m) => m.content)); // verbatim, thinking included
    expect(JSON.stringify(second.requests[0]!.system)).toBe(JSON.stringify(first.requests[0]!.system));
    expect(JSON.stringify(second.requests[0]!.tools)).toBe(JSON.stringify(first.requests[0]!.tools));
    const after = await repo.listMessages(A.userId, first.conversationId);
    expect(after.slice(0, 4).map((m) => m.content)).toEqual(stored.map((m) => m.content)); // earlier rows untouched
    expect(after.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5, 6]);

    const req = first.requests[0]!;
    expect(req).toMatchObject({ model: "claude-sonnet-5-5", betas: ["server-side-fallback-2026-07-01", "advisor-tool-2026-03-01"], fallbacks: "default", output_config: { effort: "low" }, tool_choice: { type: "auto" } });
    expect((req.tools as Array<{ type?: string; name: string; model?: string }>).at(-1)).toMatchObject({ type: "advisor_20260301", name: "advisor", model: "claude-opus-5-5" });
    expect(req).not.toHaveProperty("thinking");
    expect(JSON.stringify(req.system)).not.toMatch(/\d{4}-\d{2}-\d{2}/); // nothing volatile in the cached prefix
    const userTurn = JSON.stringify((req.messages as Array<{ content: unknown }>)[0]!.content);
    expect(userTurn).toContain(today); // volatile context rides in the latest user turn
    expect(userTurn).toContain("Routines right now"); // the routines snapshot too, so edits need no get_routines call
    expect(userTurn).toMatch(/\d\d:\d\d Snack \[[a-z_]+\] [0-9a-f-]{36}/);
  }, 60_000);

  it("persists the exact token breakdown and served model per call, and getUsage totals them", async () => {
    await freshConversation();
    const day = { from: today, to: today };
    const before = await assistant.getUsage(A, day);
    const usage = { input_tokens: 1000, cache_read_input_tokens: 4000, cache_creation_input_tokens: 500, output_tokens: 200 };
    const { conversationId } = await turn(A, "drank 250 ml water", [
      { stop_reason: "tool_use", model: "claude-haiku-5-5", usage, content: [toolUse("log_water", { amount_ml: 250 })] },
      { stop_reason: "end_turn", model: "claude-haiku-5-5", usage, content: [say("Logged.")] },
    ]);
    const rows = (await repo.listMessages(A.userId, conversationId)).filter((m) => m.role === "assistant");
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r).toMatchObject({ uncachedInputTokens: 1000, cacheReadTokens: 4000, cacheWriteTokens: 500, outputTokens: 200, inputTokens: 5500, model: "claude-haiku-5-5" });
    }
    const pricing = await import("@/modules/assistant/domain/pricing");
    const each = pricing.costOf({ uncachedInputTokens: 1000, cacheReadTokens: 4000, cacheWriteTokens: 500, outputTokens: 200 }, "claude-haiku-5-5")!;
    const after = await assistant.getUsage(A, day);
    expect(after.totals.calls - before.totals.calls).toBe(2);
    expect(after.totals.costUsd - before.totals.costUsd).toBeCloseTo(2 * each, 10);
    expect(after.turns[0]).toMatchObject({ prompt: "drank 250 ml water", tiers: ["Haiku"], tools: ["log_water"], calls: 2 });
  }, 60_000);

  it("routes a short logging line to Haiku (no advisor, no fallbacks) and the next planning turn to Sonnet, with valid requests", async () => {
    await freshConversation();
    const first = await turn(A, "drank 300 ml water", [{ stop_reason: "end_turn", model: "claude-haiku-5-5", content: [say("Noted.")] }]);
    const h = first.requests[0]!;
    expect(h).toMatchObject({ model: "claude-haiku-5-5", output_config: { effort: "low" }, betas: ["server-side-fallback-2026-07-01", "advisor-tool-2026-03-01"] });
    expect(h).not.toHaveProperty("fallbacks");
    expect(h).not.toHaveProperty("thinking");
    expect((h.tools as Array<{ name: string }>).some((x) => x.name === "advisor")).toBe(false);
    const haikuTools = (h.tools as Array<{ name: string }>).map((x) => x.name).sort();
    expect(haikuTools).toEqual(["get_today", "log_meal", "log_water", "search_foods"]); // no routine or vacation tools

    const second = await turn(A, "Plan my week around a trip on Friday", [{ stop_reason: "end_turn", content: [say("Sure.")] }], first.conversationId);
    const s = second.requests[0]!;
    expect(s).toMatchObject({ model: "claude-sonnet-5-5", fallbacks: "default" });
    expect((s.tools as Array<{ name: string }>).at(-1)!.name).toBe("advisor");
    const sent = s.messages as Array<{ role: string; content: unknown }>;
    sent.forEach((m, i) => expect(m.role).toBe(i % 2 === 0 ? "user" : "assistant")); // alternating, valid
    // the Haiku-written history is replayed unchanged
    const stored = await repo.listMessages(A.userId, first.conversationId);
    expect(sent[1]!.content).toEqual(stored[1]!.content);
  }, 60_000);

  it("tells the model what the user undid since their last message, and refuses a tool the turn did not expose", async () => {
    await freshConversation();
    const first = await turn(A, "drank 100 ml water", [
      { stop_reason: "tool_use", content: [toolUse("log_water", { amount_ml: 100 })] },
      { stop_reason: "end_turn", content: [say("Logged.")] },
    ]);
    const actionId = (first.events.find((e) => e.type === "tool_end") as { actionId: string }).actionId;
    await assistant.undoAction(A, actionId); // outside the chat
    const next = await turn(
      A,
      "Drank 500 ml water",
      [
        { stop_reason: "tool_use", model: "claude-haiku-5-5", content: [toolUse("remove_routine_items", { title: "Snack", start: "16:00" }, "toolu_gated")] },
        { stop_reason: "end_turn", model: "claude-haiku-5-5", content: [say("ok")] },
      ],
      first.conversationId,
    );
    const names = (next.requests[0]!.tools as Array<{ name: string }>).map((x) => x.name);
    expect(names).not.toContain("remove_routine_items");
    expect(names).not.toContain("start_vacation");
    const userTurn = JSON.stringify((next.requests[0]!.messages as Array<{ content: unknown }>).at(-1)!.content);
    expect(userTurn).toMatch(/Since your last reply the user undid: Logged 100 ml of water/);
    expect(userTurn).toContain("never redo them unless asked again");
    // even if the model calls a hidden tool, nothing runs
    expect(next.events.find((e) => e.type === "tool_end")).toMatchObject({ ok: false });
    expect((await snackItems(A.userId)).every((i) => !i.deletedAt)).toBe(true);
  }, 60_000);

  it("never stores an empty assistant message: a tools-only turn gets a composed, display-only reply and the next request stays valid", async () => {
    await freshConversation();
    const { events, conversationId } = await turn(A, "Drank 250 ml water", [
      { stop_reason: "tool_use", model: "claude-haiku-5-5", content: [toolUse("log_water", { amount_ml: 250 })] },
      { stop_reason: "end_turn", model: "claude-haiku-5-5", content: [] },
    ]);
    const text = events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");
    expect(text).toMatch(/^Done\. Logged 250 ml of water/);
    expect(events.at(-1)).toMatchObject({ type: "done" });
    const rows = await repo.listMessages(A.userId, conversationId);
    expect(rows.every((r) => !Array.isArray(r.content) || r.content.length > 0)).toBe(true);
    expect(rows.at(-1)).toMatchObject({ role: "assistant", content: { displayOnly: true }, displayText: text, model: "claude-haiku-5-5" });
    expect(rows.at(-1)!.inputTokens).toBe(100); // the call is still billed and counted

    const next = await turn(A, "Thanks", [{ stop_reason: "end_turn", content: [say("Anytime.")] }], conversationId);
    const sent = next.requests[0]!.messages as Array<{ role: string; content: Array<{ type: string }> }>;
    expect(sent.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(sent[2]!.content[0]!.type).toBe("tool_result");
  }, 60_000);

  it("after 14 s it starts no new model call: the reply comes from the tool summaries, and the next turn builds a valid request", async () => {
    await freshConversation();
    let now = 0;
    const clock = () => now;
    const { events, requests, conversationId } = await turn(
      A,
      "Plan my day: log 200 ml water",
      [
        { stop_reason: "tool_use", elapse: () => (now += 15_000), content: [toolUse("log_water", { amount_ml: 200 })] },
        { stop_reason: "end_turn", content: [say("never reached")] },
      ],
      undefined,
      { clock },
    );
    expect(requests).toHaveLength(1); // no further model call
    const text = events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("");
    expect(text).toMatch(/^Done\. Logged 200 ml of water/);
    expect(events.at(-1)).toMatchObject({ type: "done", truncated: true });

    const rows = await repo.listMessages(A.userId, conversationId);
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant", "user", "assistant"]);
    const last = rows.at(-1)!;
    expect(last.displayText).toBe(text);
    expect(last.content).toEqual({ displayOnly: true }); // the last stored row was the tool results, so no API content
    expect(last.inputTokens).toBeNull();

    // the UI still shows the reply
    const latest = await assistant.getLatestConversation(A);
    expect(latest.items.filter((i) => i.kind === "assistant").at(-1)).toMatchObject({ text });

    const next = await turn(A, "Thanks", [{ stop_reason: "end_turn", content: [say("Anytime.")] }], conversationId);
    const sent = next.requests[0]!.messages as Array<{ role: string; content: Array<{ type: string }> }>;
    expect(sent.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(sent[2]!.content[0]!.type).toBe("tool_result"); // tool results first, then the new message in the same user turn
    expect(sent[2]!.content.slice(1).every((b) => b.type !== "tool_result")).toBe(true);
    expect(JSON.stringify(sent)).not.toContain("displayOnly");
  }, 60_000);

  it("aborts a model call that outlives the budget and finishes the turn the same way", async () => {
    const { events, requests } = await turn(
      A,
      "Plan something slow",
      [
        { stop_reason: "tool_use", content: [toolUse("log_water", { amount_ml: 100 })] },
        { stop_reason: "end_turn", hang: true, content: [] },
      ],
      undefined,
      { clock: () => 0, budget: { startDeadlineMs: 60_000, abortMs: 300 } }, // a frozen clock: each call may run 300 ms
    );
    expect(requests).toHaveLength(2);
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: "done", truncated: true });
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toMatch(/^Done\. Logged 100 ml of water/);
  }, 60_000);

  it("won't let a tool touch another user's rows", async () => {
    const [bItem] = await t.db.routineItem.findMany({ where: { userId: B.userId, deletedAt: null } });
    const { events, requests } = await turn(A, "move that", [
      { stop_reason: "tool_use", content: [toolUse("update_routine_item", { item_ids: [bItem!.id], start: "03:00" })] },
      { stop_reason: "end_turn", content: [say("I couldn't find that.")] },
    ]);
    expect(events.find((e) => e.type === "tool_end")).toMatchObject({ ok: false });
    const results = JSON.stringify(requests[1]!.messages);
    expect(results).toContain("is_error");
    expect((await t.db.routineItem.findUniqueOrThrow({ where: { id: bItem!.id } })).startMinute).toBe(bItem!.startMinute);
  }, 60_000);

  it("stops after 8 tool rounds", async () => {
    const turns: Turn[] = Array.from({ length: 9 }, () => ({ stop_reason: "tool_use" as const, content: [toolUse("list_vacations", {})] }));
    const { events, requests } = await turn(A, "loop", turns);
    expect(requests).toHaveLength(8);
    expect(events.at(-1)).toMatchObject({ type: "done" });
  }, 60_000);

  it("answers 429-style once the daily message limit is used", async () => {
    const { localDayBounds } = timeLib;
    await repo.bumpWindow(`tempo:messages:${B.userId}`, localDayBounds(today, B.tz).start, 60);
    const { client } = scriptedClient([]);
    const err = await chat.prepareChat(B, { message: "one more" }, { client }).catch((e) => e);
    expect(err).toBeInstanceOf(assistant.QuotaError);
    expect((err as InstanceType<typeof assistant.QuotaError>).message).toMatch(/today's 60 messages/);
    expect((err as InstanceType<typeof assistant.QuotaError>).retryAfterSec).toBeGreaterThan(0);
  }, 60_000);

  it("says Tempo isn't set up when there is no client", async () => {
    await expect(chat.prepareChat(A, { message: "hi" }, { client: null })).rejects.toBeInstanceOf(chat.NotConfiguredError);
  });

  it("purges expired conversations and their files", async () => {
    const id = randomUUID();
    await t.db.assistantConversation.create({ data: { id, userId: A.userId, lastMessageAt: new Date(0), expiresAt: new Date(1000) } });
    await t.db.assistantFile.create({ data: { id: randomUUID(), userId: A.userId, conversationId: id, anthropicFileId: `file_${id}`, mediaType: "image/jpeg", bytes: 10 } });
    const deleted: string[] = [];
    const client = { files: { delete: async (f: string) => void deleted.push(f) } } as never;
    const res = await assistant.purgeExpiredConversations(client);
    expect(deleted).toContain(`file_${id}`);
    expect(res.conversations).toBeGreaterThanOrEqual(1);
    expect(await t.db.assistantConversation.count({ where: { id } })).toBe(0);
  }, 60_000);
});
