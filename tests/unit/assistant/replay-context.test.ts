import { describe, expect, it } from "vitest";
import { buildContextText, summarizeForCarryOver } from "@/modules/assistant/domain/context";
import { countImages, displayTextOf, isToolResultMessage, replayAssistantContent, toApiMessages } from "@/modules/assistant/domain/replay";
import { SYSTEM_PROMPT } from "@/modules/assistant/domain/system-prompt";
import { fitWithin } from "@/components/pulse/tempo/image-resize";

describe("history replay (append-only)", () => {
  const stored = [
    { type: "thinking", thinking: "", signature: "sig" },
    { type: "text", text: "Done.", citations: null },
    { type: "tool_use", id: "t", name: "get_today", input: {} },
  ];
  it("returns stored content untouched when there was no fallback", () => {
    expect(replayAssistantContent(stored)).toBe(stored);
    expect(toApiMessages([{ role: "assistant", content: stored }])[0]!.content).toBe(stored);
  });
  it("leaves user content untouched", () => {
    const user = [{ type: "image", source: { type: "file", file_id: "f" } }, { type: "text", text: "hi" }];
    expect(toApiMessages([{ role: "user", content: user }])[0]!.content).toBe(user);
  });
  it("drops only thinking/tool_use blocks before the last fallback block, keeping it in place", () => {
    const fb = { type: "fallback", from: { model: "a" }, to: { model: "b" } };
    const mixed = [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "partial" }, { type: "tool_use", id: "x" }, fb, { type: "thinking", thinking: "", signature: "s2" }, { type: "text", text: "rest" }];
    expect(replayAssistantContent(mixed)).toEqual([mixed[1], fb, mixed[4], mixed[5]]);
  });
  it("reads display text and detects tool-result and image blocks", () => {
    expect(displayTextOf(stored)).toBe("Done.");
    expect(isToolResultMessage([{ type: "tool_result", tool_use_id: "t", content: "{}" }])).toBe(true);
    expect(isToolResultMessage([{ type: "text", text: "x" }])).toBe(false);
    expect(countImages([{ type: "image" }, { type: "image" }, { type: "text" }])).toBe(2);
  });
});

describe("system prompt and context", () => {
  it("keeps volatile data out of the cached system prompt", () => {
    expect(SYSTEM_PROMPT).not.toMatch(/\b20\d\d-\d\d-\d\d\b/);
    expect(SYSTEM_PROMPT).toContain("Tempo");
  });
  it("puts date, time, zone, plan and summary in the per-turn context", () => {
    const text = buildContextText({ today: "2026-11-30", weekday: "Monday", localTime: "14:05", tz: "Asia/Kolkata", planLines: ["16:00 Snack [upcoming]"], carriedSummary: "User: hi" });
    expect(text).toContain("Monday 2026-11-30");
    expect(text).toContain("14:05 (Asia/Kolkata)");
    expect(text).toContain("- 16:00 Snack [upcoming]");
    expect(text).toContain("Earlier in this chat: User: hi");
  });
  it("summarizes a long chat from displayed text only, newest last, within the budget", () => {
    const msgs = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), displayText: `message number ${i} ${"x".repeat(100)}` }));
    const s = summarizeForCarryOver([{ role: "user", displayText: null }, ...msgs], 600)!;
    expect(s.length).toBeLessThanOrEqual(600);
    expect(s).toContain("message number 39");
    expect(s).not.toContain("message number 0 ");
    expect(summarizeForCarryOver([])).toBeNull();
  });
});

describe("photo resize", () => {
  it("fits the long edge to 1568 without enlarging", () => {
    expect(fitWithin(3136, 1568)).toEqual({ width: 1568, height: 784 });
    expect(fitWithin(1000, 4000)).toEqual({ width: 392, height: 1568 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
