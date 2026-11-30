import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping Tempo tests: DATABASE_URL is not set.");

// A scripted stand-in for the Anthropic client: each call to stream() plays the next scripted turn.
type Block = Record<string, unknown>;
type Turn = { content: Block[]; stop_reason: "end_turn" | "tool_use" };

function scriptedClient(turns: Turn[]) {
  const requests: Array<Record<string, unknown>> = [];
  let i = 0;
  const client = {
    beta: {
      messages: {
        stream(params: Record<string, unknown>) {
          requests.push(JSON.parse(JSON.stringify(params)));
          const turn = turns[i++];
          if (!turn) throw new Error("script exhausted");
          const message = { ...turn, usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } };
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

  async function turn(ctx: typeof A, message: string, turns: Turn[], conversationId?: string) {
    const { client, requests } = scriptedClient(turns);
    const prepared = await chat.prepareChat(ctx, { message, conversationId }, { client });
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
    expect(req).toMatchObject({ model: "claude-opus-5-5", betas: ["server-side-fallback-2026-07-01"], fallbacks: "default", output_config: { effort: "medium" }, tool_choice: { type: "auto" } });
    expect(req).not.toHaveProperty("thinking");
    expect(JSON.stringify(req.system)).not.toMatch(/\d{4}-\d{2}-\d{2}/); // nothing volatile in the cached prefix
    const userTurn = JSON.stringify((req.messages as Array<{ content: unknown }>)[0]!.content);
    expect(userTurn).toContain(today); // volatile context rides in the latest user turn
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
