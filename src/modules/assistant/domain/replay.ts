// History is append-only: every API message's content array is stored verbatim and replayed unchanged
// (thinking blocks included). The only transform is the documented one for refusal fallbacks, and it is
// a pure function of what is stored, so a replayed prefix is byte-identical from turn to turn.

type Block = { type?: unknown } & Record<string, unknown>;

const BEFORE_FALLBACK_OMITTED = new Set(["thinking", "redacted_thinking", "tool_use"]);

/**
 * After a mid-output fallback, thinking / redacted_thinking / tool_use blocks that appear BEFORE the last
 * `fallback` block must not be echoed back; the fallback block itself stays exactly where it was.
 * Content without a fallback block is returned as is.
 */
export function replayAssistantContent(content: unknown): unknown {
  if (!Array.isArray(content)) return content;
  let boundary = -1;
  content.forEach((b: Block, i) => {
    if (b && b.type === "fallback") boundary = i;
  });
  if (boundary < 0) return content;
  return content.filter((b: Block, i) => i >= boundary || !(b && BEFORE_FALLBACK_OMITTED.has(String(b.type))));
}

export type StoredMessage = { role: "user" | "assistant"; content: unknown };
export type ApiMessage = { role: "user" | "assistant"; content: unknown };

export function toApiMessages(rows: readonly StoredMessage[]): ApiMessage[] {
  return rows.map((r) => ({ role: r.role, content: r.role === "assistant" ? replayAssistantContent(r.content) : r.content }));
}

/** The plain text a stored assistant/user content array shows in the UI (text blocks joined). */
export function displayTextOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b: Block) => b && b.type === "text" && typeof b.text === "string")
    .map((b: Block) => b.text as string)
    .join("");
}

/** True for a user message that only carries tool results (never shown in the transcript). */
export function isToolResultMessage(content: unknown): boolean {
  return Array.isArray(content) && content.length > 0 && content.every((b: Block) => b && b.type === "tool_result");
}

export function countImages(content: unknown): number {
  return Array.isArray(content) ? content.filter((b: Block) => b && b.type === "image").length : 0;
}
