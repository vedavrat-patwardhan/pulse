import { describe, expect, it } from "vitest";
import { MODEL_HAIKU, MODEL_OPUS, MODEL_SONNET } from "@/modules/assistant/domain/constants";
import { buildContextText, routineSnapshotLines, undoneLines } from "@/modules/assistant/domain/context";
import { SYSTEM_PROMPT } from "@/modules/assistant/domain/system-prompt";
import { allowedToolNames, GATED_TOOLS, HAIKU_ROUTE, HAIKU_TOOLS, routeTurn, SONNET_ROUTE } from "@/modules/assistant/domain/model-router";
import { callCost, costOf, formatUsd, tierLabel, USD_INR, usdToInr } from "@/modules/assistant/domain/pricing";
import { DISPLAY_ONLY_CONTENT, recentToolNames, summaryRow, toApiMessages } from "@/modules/assistant/domain/replay";
import { callTimeoutMs, canStartModelCall, composeEmptyReplySummary, composeTruncatedSummary } from "@/modules/assistant/domain/time-budget";
import { aggregateUsage, type UsageRow } from "@/modules/assistant/domain/usage";
import { parseSse, encodeEvent } from "@/modules/assistant/domain/sse";
import { parseMarkdown } from "@/components/pulse/tempo/markdown";

const u = (uncachedInputTokens: number, cacheReadTokens: number, cacheWriteTokens: number, outputTokens: number) => ({ uncachedInputTokens, cacheReadTokens, cacheWriteTokens, outputTokens });

describe("pricing", () => {
  it("prices each token type per million at the model's rates", () => {
    // 1M uncached + 1M cache read + 1M cache write + 1M output on Opus 5.5
    expect(costOf(u(1e6, 1e6, 1e6, 1e6), MODEL_OPUS)).toBeCloseTo(4 + 0.2 + 5 + 20, 10);
    expect(costOf(u(1e6, 1e6, 1e6, 1e6), MODEL_SONNET)).toBeCloseTo(2 + 0.1 + 2.5 + 10, 10);
    expect(costOf(u(1e6, 1e6, 1e6, 1e6), MODEL_HAIKU)).toBeGreaterThan(0);
  });
  it("cache write is 1.25x input on Opus", () => {
    expect(costOf(u(0, 0, 1e6, 0), MODEL_OPUS)).toBeCloseTo(4 * 1.25, 10);
  });
  it("Haiku bills the long-prompt tier above 100K input tokens", () => {
    expect(costOf(u(100_000, 0, 0, 0), MODEL_HAIKU)).toBeCloseTo(0.01, 10);
    expect(costOf(u(100_001, 0, 0, 0), MODEL_HAIKU)).toBeCloseTo((100_001 * 0.5) / 1e6, 10);
  });
  it("an unknown model has no cost", () => {
    expect(costOf(u(1, 1, 1, 1), "claude-mystery-9")).toBeNull();
    expect(costOf(u(1, 1, 1, 1), null)).toBeNull();
    expect(costOf(u(1, 1, 1, 1))).not.toBeNull(); // omitted model means the default (Opus) price
    expect(callCost(u(1, 0, 0, 1), MODEL_SONNET, [{ ...u(1, 0, 0, 1), model: "claude-mystery-9" }])).toBeNull();
  });
  it("adds advisor tokens at the advisor's rates", () => {
    const exec = costOf(u(1000, 0, 0, 100), MODEL_SONNET)!;
    const adv = costOf(u(500, 0, 0, 200), MODEL_OPUS)!;
    expect(callCost(u(1000, 0, 0, 100), MODEL_SONNET, [{ ...u(500, 0, 0, 200), model: MODEL_OPUS }])).toBeCloseTo(exec + adv, 12);
  });
  it("formats and converts", () => {
    expect(USD_INR).toBe(84);
    expect(usdToInr(0.5)).toBe(42);
    expect(formatUsd(0.0213)).toBe("$0.02");
    expect(formatUsd(0.0012)).toBe("$0.001");
    expect(tierLabel("claude-haiku-5-5")).toBe("Haiku");
    expect(tierLabel("x")).toBeNull();
  });
});

describe("model router", () => {
  const route = (message: string, extra: Partial<{ hasImages: boolean; recentToolNames: string[] }> = {}) => routeTurn({ message, hasImages: false, recentToolNames: [], ...extra });
  it("sends a single short logging line to Haiku, without advisor or fallbacks", () => {
    for (const m of ["drank 500 ml water", "I had 2 rotis and dal for lunch", "had a glass of milk", "ate an apple", "had a glass of water"]) expect(route(m), m).toBe(HAIKU_ROUTE);
    expect(HAIKU_ROUTE).toMatchObject({ model: MODEL_HAIKU, effort: "low", advisor: false, fallbacks: false });
  });
  it("sends everything else to Sonnet with the advisor and fallbacks", () => {
    expect(SONNET_ROUTE).toMatchObject({ model: MODEL_SONNET, effort: "low", advisor: true, fallbacks: true });
    const sonnet = [
      "Remove my 4 PM snack",
      "I'm on vacation next week",
      "How did I sleep this week?",
      "drank water and had lunch", // two intents
      "move dinner to 8 PM",
      "what should I eat?",
      "hello",
      "",
      "had lunch " + "x".repeat(200),
    ];
    for (const m of sonnet) expect(route(m), m).toBe(SONNET_ROUTE);
  });
  it("photos and non-logging follow-ups stay on Sonnet, but a plain log goes back to Haiku after a routine change", () => {
    expect(route("had lunch", { hasImages: true })).toBe(SONNET_ROUTE);
    expect(route("yes", { recentToolNames: ["update_routine_item"] })).toBe(SONNET_ROUTE);
    expect(route("drank 300 ml water", { recentToolNames: ["update_routine_item"] })).toBe(HAIKU_ROUTE);
    expect(route("Drank 250 ml water", { recentToolNames: ["remove_routine_items"] })).toBe(HAIKU_ROUTE);
  });
  it("finds the tools the latest turn used", () => {
    const rows = [
      { role: "user" as const, content: [{ type: "text", text: "old" }] },
      { role: "assistant" as const, content: [{ type: "tool_use", id: "a", name: "get_today", input: {} }] },
      { role: "user" as const, content: [{ type: "tool_result", tool_use_id: "a", content: "{}" }] },
      { role: "assistant" as const, content: [{ type: "text", text: "ok" }] },
      { role: "user" as const, content: [{ type: "text", text: "new" }] },
      { role: "assistant" as const, content: [{ type: "tool_use", id: "b", name: "log_water", input: {} }] },
      { role: "user" as const, content: [{ type: "tool_result", tool_use_id: "b", content: "{}" }] },
      { role: "assistant" as const, content: [{ type: "tool_use", id: "c", name: "get_routines", input: {} }, { type: "text", text: "x" }] },
    ];
    expect(recentToolNames(rows)).toEqual(["get_routines", "log_water"]);
  });
});

describe("time budget", () => {
  it("starts a model call only while the turn is younger than 14 s", () => {
    expect(canStartModelCall(0)).toBe(true);
    expect(canStartModelCall(13_999)).toBe(true);
    expect(canStartModelCall(14_000)).toBe(false);
    expect(canStartModelCall(22_000)).toBe(false);
  });
  it("aborts a running call when the turn reaches 22 s", () => {
    expect(callTimeoutMs(0)).toBe(22_000);
    expect(callTimeoutMs(6_000)).toBe(16_000);
    expect(callTimeoutMs(30_000)).toBe(0);
  });
  it("composes the reply from this turn's reported changes only", () => {
    const text = composeTruncatedSummary([
      { ok: true, changed: false, summary: "Read 3 routines" },
      { ok: true, changed: true, summary: "Removed Snack (16:00) from 4 routines and today's plan." },
      { ok: true, changed: true, summary: "Renamed Breakfast to Lunch (09:30)" },
      { ok: false, changed: false, summary: "Couldn't find that item" },
    ]);
    expect(text).toContain("Done. Removed Snack (16:00) from 4 routines and today's plan. Renamed Breakfast to Lunch (09:30).");
    expect(text).toContain("Couldn't finish: Couldn't find that item.");
    expect(text).not.toContain("Read 3 routines");
  });
  it("composes a reply when the model wrote no text", () => {
    expect(composeEmptyReplySummary([{ ok: true, changed: true, summary: "Logged 250 ml of water (750 ml today)" }])).toBe("Done. Logged 250 ml of water (750 ml today).");
    expect(composeEmptyReplySummary([{ ok: true, changed: false, summary: "Read today" }])).toMatch(/nothing to add/);
    expect(composeEmptyReplySummary([])).toMatch(/say that another way/);
    expect(composeEmptyReplySummary([{ ok: true, changed: true, summary: "Logged." }])).not.toMatch(/out of time/);
  });
  it("says nothing was changed when no tool changed anything", () => {
    expect(composeTruncatedSummary([])).toMatch(/nothing was changed/);
    expect(composeTruncatedSummary([{ ok: true, changed: false, summary: "Read 3 routines" }])).toMatch(/nothing was changed/);
  });
});

describe("history after a turn that ran out of time", () => {
  const user = { role: "user" as const, content: [{ type: "text", text: "remove snack" }] };
  const toolUse = { role: "assistant" as const, content: [{ type: "tool_use", id: "t1", name: "remove_routine_items", input: {} }] };
  const results = { role: "user" as const, content: [{ type: "tool_result", tool_use_id: "t1", content: "{}" }] };
  const next = { role: "user" as const, content: [{ type: "text", text: "context" }, { type: "text", text: "thanks" }] };

  it("stores the reply as display-only metadata when the last row is the tool results", () => {
    const row = summaryRow("user", "Done.");
    expect(row.content).toBe(DISPLAY_ONLY_CONTENT);
    expect(row.displayText).toBe("Done.");
  });
  it("stores a real assistant text block only after an assistant message", () => {
    expect(summaryRow("assistant", "Done.").content).toEqual([{ type: "text", text: "Done." }]);
  });
  it("skips the display-only row and joins the next user message into the tool-result turn, tool_result first", () => {
    const api = toApiMessages([user, toolUse, results, { role: "assistant", content: DISPLAY_ONLY_CONTENT }, next]);
    expect(api.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(api[2]!.content).toEqual([results.content[0], ...next.content]);
  });
  it("puts tool_result blocks first even if the joined message came first", () => {
    const api = toApiMessages([user, toolUse, { role: "user", content: [{ type: "text", text: "a" }] }, results]);
    expect((api[2]!.content as Array<{ type: string }>)[0]!.type).toBe("tool_result");
  });
  it("alternates roles so the request is valid", () => {
    const api = toApiMessages([user, toolUse, results, { role: "assistant", content: DISPLAY_ONLY_CONTENT }, next]);
    api.forEach((m, i) => expect(m.role).toBe(i % 2 === 0 ? "user" : "assistant"));
  });
  it("leaves out a stored assistant message with empty content", () => {
    const api = toApiMessages([user, toolUse, results, { role: "assistant", content: [] }, next]);
    expect(api.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(api.every((m) => !(Array.isArray(m.content) && m.content.length === 0))).toBe(true);
  });
  it("tells the model to finish with a confirming sentence after tools", () => {
    expect(SYSTEM_PROMPT).toMatch(/After using tools, always finish with one short sentence confirming what changed/);
  });
  it("does not touch an ordinary history", () => {
    const rows = [user, { role: "assistant" as const, content: [{ type: "text", text: "hi" }] }];
    const api = toApiMessages(rows);
    expect(api).toHaveLength(2);
    expect(api[0]!.content).toBe(user.content);
  });
});

describe("context routines snapshot", () => {
  it("lists template names and HH:MM title [category] id, sorted by time", () => {
    const lines = routineSnapshotLines([{ id: "t1", name: "Weekday", active: true, items: [{ id: "i2", title: "Lunch", category: "meal", startMinute: 780 }, { id: "i1", title: "Wake", category: "sleep", startMinute: 390 }] }]);
    expect(lines).toEqual(["Weekday (template t1)", "  06:30 Wake [sleep] i1", "  13:00 Lunch [meal] i2"]);
    const text = buildContextText({ today: "2026-11-30", weekday: "Monday", localTime: "10:00", tz: "Asia/Kolkata", routineLines: lines });
    expect(text).toContain("  06:30 Wake [sleep] i1");
  });
});

describe("usage aggregation", () => {
  const at = (iso: string) => new Date(iso);
  const dayOf = (d: Date) => d.toISOString().slice(0, 10);
  const call = (seq: number, iso: string, over: Partial<Extract<UsageRow, { kind: "call" }>> = {}): UsageRow => ({
    kind: "call",
    conversationId: "c1",
    seq,
    createdAt: at(iso),
    toolNames: [],
    inputTokens: 1_000_000,
    outputTokens: 0,
    uncachedInputTokens: 1_000_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    model: MODEL_OPUS,
    advisor: [],
    ...over,
  });
  const prompt = (seq: number, iso: string, text: string): UsageRow => ({ kind: "prompt", conversationId: "c1", seq, createdAt: at(iso), prompt: text });

  it("groups calls per day and per turn with exact costs", () => {
    const report = aggregateUsage(
      [
        prompt(1, "2026-11-29T10:00:00Z", "remove snack"),
        call(2, "2026-11-29T10:00:05Z", { toolNames: ["remove_routine_items"], inputTokens: 500_000, uncachedInputTokens: 100_000, cacheReadTokens: 400_000, outputTokens: 10_000 }),
        call(3, "2026-11-29T10:00:20Z", { model: MODEL_SONNET }),
        prompt(4, "2026-11-30T09:00:00Z", "drank water"),
        call(5, "2026-11-30T09:00:03Z", { model: MODEL_HAIKU, inputTokens: 1000, uncachedInputTokens: 1000 }),
      ],
      { dayOf },
    );
    expect(report.days.map((d) => d.date)).toEqual(["2026-11-29", "2026-11-30"]);
    const first = 100_000 * 4 / 1e6 + 400_000 * 0.2 / 1e6 + 10_000 * 20 / 1e6; // call 2
    expect(report.days[0]!.costUsd).toBeCloseTo(first + 2, 10); // + 1M uncached on Sonnet
    expect(report.days[0]!.calls).toBe(2);
    expect(report.days[0]!.costInr).toBeCloseTo(report.days[0]!.costUsd * 84, 10);
    expect(report.turns.map((t) => t.prompt)).toEqual(["drank water", "remove snack"]); // newest first
    expect(report.turns[1]!.tools).toEqual(["remove_routine_items"]);
    expect(report.turns[1]!.tiers).toEqual(["Opus", "Sonnet"]);
    expect(report.turns[0]!.tiers).toEqual(["Haiku"]);
    expect(report.totals.calls).toBe(3);
    expect(report.approximate).toBe(true);
  });
  it("estimates rows with no breakdown as all-uncached and flags them", () => {
    const report = aggregateUsage([prompt(1, "2026-11-01T10:00:00Z", "old"), call(2, "2026-11-01T10:00:01Z", { uncachedInputTokens: null, cacheReadTokens: null, cacheWriteTokens: null, model: null, inputTokens: 2_000_000, outputTokens: 0 })], { dayOf });
    expect(report.days[0]!.costUsd).toBeCloseTo(8, 10); // 2M x $4, priced as Opus
    expect(report.days[0]!.estimate).toBe(true);
    expect(report.turns[0]!.estimate).toBe(true);
  });
  it("includes advisor tokens at Opus rates and leaves unknown-model cost out", () => {
    const withAdvisor = aggregateUsage([call(1, "2026-11-01T10:00:00Z", { model: MODEL_SONNET, inputTokens: 0, uncachedInputTokens: 0, advisor: [{ model: MODEL_OPUS, ...u(1_000_000, 0, 0, 0) }] })], { dayOf });
    expect(withAdvisor.totals.costUsd).toBeCloseTo(4, 10);
    const unknown = aggregateUsage([call(1, "2026-11-01T10:00:00Z", { model: "claude-mystery-9" })], { dayOf });
    expect(unknown.totals.costUsd).toBe(0);
    expect(unknown.totals.unpriced).toBe(true);
  });
  it("limits the number of turns", () => {
    const rows = Array.from({ length: 30 }, (_, i) => prompt(i + 1, `2026-11-01T10:${String(i).padStart(2, "0")}:00Z`, `p${i}`));
    expect(aggregateUsage(rows, { dayOf, maxTurns: 20 }).turns).toHaveLength(20);
  });
});

describe("unchanged pieces", () => {
  it("the done event carries usage and cost through the stream", () => {
    const e = { type: "done" as const, conversationId: "c", messageId: "m", costUsd: 0.0213, truncated: true, usage: { calls: 2, inputTokens: 10, uncachedInputTokens: 5, cacheReadTokens: 5, cacheWriteTokens: 0, outputTokens: 3 } };
    expect(parseSse(encodeEvent(e)).events[0]).toEqual(e);
  });
  it("markdown rendering is unaffected", () => {
    expect(parseMarkdown("Hello **world**")).toHaveLength(1);
  });
});

describe("tool gating and undo awareness", () => {
  const ALL = ["get_today", "get_routines", "search_foods", "list_vacations", "get_summary", "update_routine_item", "remove_routine_items", "add_routine_item", "log_meal", "log_water", "start_vacation", "end_vacation"];
  const tools = (message: string, recent: string[] = [], hasImages = false) => {
    const route = routeTurn({ message, hasImages, recentToolNames: recent });
    return { route, set: allowedToolNames(route, { message, recentToolNames: recent }, ALL) };
  };
  it("gives a water line no routine or vacation tools", () => {
    const { route, set } = tools("Drank 500 ml water");
    expect(route).toBe(HAIKU_ROUTE);
    expect([...set].sort()).toEqual([...HAIKU_TOOLS].sort());
    for (const g of GATED_TOOLS) expect(set.has(g)).toBe(false);
  });
  it("Haiku only ever gets log_water, search_foods, log_meal and get_today", () => {
    expect([...HAIKU_TOOLS].sort()).toEqual(["get_today", "log_meal", "log_water", "search_foods"]);
  });
  it("exposes routine tools when the message asks to change routines, plans or vacations", () => {
    for (const m of ["Remove my 4 PM snack", "move dinner to 8", "shift my schedule", "I'm on vacation next week", "dinner at 7:30 please", "add a walk to my routine"]) {
      const { set } = tools(m);
      expect(set.has("remove_routine_items") && set.has("update_routine_item") && set.has("add_routine_item"), m).toBe(true);
    }
    expect(tools("I'm on vacation next week").set.has("start_vacation")).toBe(true);
  });
  it("hides them on Sonnet when the message is not about changing anything", () => {
    for (const m of ["How did I sleep this week?", "what should I eat for dinner", "thanks"]) {
      const { route, set } = tools(m);
      expect(route.tier).toBe("sonnet");
      expect(set.has("remove_routine_items"), m).toBe(false);
      expect(set.has("get_routines")).toBe(true); // reads stay
    }
    expect(tools("had lunch", [], true).set.has("update_routine_item")).toBe(false);
  });
  it("a short follow-up in a routine change keeps the routine tools", () => {
    expect(tools("yes", ["remove_routine_items"]).set.has("remove_routine_items")).toBe(true);
  });
  it("keeps the tool order deterministic", () => {
    const { set } = tools("Remove my snack");
    expect([...set]).toEqual(ALL.filter((n) => set.has(n)));
    expect([...tools("thanks").set]).toEqual(ALL.filter((n) => !GATED_TOOLS.has(n)));
  });
  it("tells the model to act only on the current message", () => {
    expect(SYSTEM_PROMPT).toMatch(/Only create, change or delete data when the user's CURRENT message asks for it/);
    expect(SYSTEM_PROMPT).toMatch(/Never re-apply, repair or "correct" earlier changes/);
  });
  it("puts undone actions since the last user message in the per-turn context", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    const lines = undoneLines([{ summary: "Removed Snack (16:00) from 4 routines", undoneAt: new Date("2026-11-30T09:55:00Z") }], now);
    expect(lines).toEqual(["Removed Snack (16:00) from 4 routines (5 min ago)"]);
    const text = buildContextText({ today: "2026-11-30", weekday: "Monday", localTime: "15:30", tz: "Asia/Kolkata", undoneLines: lines });
    expect(text).toContain("Since your last reply the user undid: Removed Snack (16:00) from 4 routines (5 min ago).");
    expect(text).toContain("never redo them unless asked again");
    expect(buildContextText({ today: "2026-11-30", weekday: "Monday", localTime: "15:30", tz: "x" })).not.toContain("undid");
  });
});
