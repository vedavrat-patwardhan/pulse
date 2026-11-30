// The stream between POST /api/assistant/chat and the browser: Server-Sent-Events framing
// ("data: <json>\n\n"), one JSON object per event. Pure, so both sides share it.

/** Tokens this turn used across all its model calls. */
export type TurnUsage = { calls: number; inputTokens: number; uncachedInputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; outputTokens: number };

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "tool_start"; id: string; name: string; label: string }
  | { type: "tool_end"; id: string; name: string; ok: boolean; summary: string; actionId?: string }
  | { type: "done"; conversationId: string; messageId: string; usage?: TurnUsage; costUsd?: number | null; truncated?: boolean }
  | { type: "error"; message: string };

export function encodeEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

const TYPES = new Set(["text", "tool_start", "tool_end", "done", "error"]);

function parseFrame(frame: string): ChatEvent | null {
  const data = frame
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).replace(/^ /, ""))
    .join("\n");
  if (!data) return null;
  try {
    const value: unknown = JSON.parse(data);
    if (typeof value === "object" && value !== null && TYPES.has((value as { type?: string }).type ?? "")) {
      return value as ChatEvent;
    }
  } catch {
    // a malformed frame is skipped, never fatal
  }
  return null;
}

/** Splits a growing buffer into complete events and the unfinished remainder. */
export function parseSse(buffer: string): { events: ChatEvent[]; rest: string } {
  const frames = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = frames.pop() ?? "";
  const events = frames.flatMap((f) => {
    const e = parseFrame(f);
    return e ? [e] : [];
  });
  return { events, rest };
}
