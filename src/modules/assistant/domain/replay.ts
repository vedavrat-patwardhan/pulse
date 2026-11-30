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

/**
 * Content of a row that is shown in the chat but never sent to the model (the reply composed locally when a
 * turn ran out of time right after its tools ran). The API needs the history to end on the tool results, so
 * the reply cannot be an assistant message there; the next user message joins the tool-result turn instead.
 */
export const DISPLAY_ONLY_CONTENT = { displayOnly: true } as const;
export const isDisplayOnly = (content: unknown): boolean =>
  typeof content === "object" && content !== null && !Array.isArray(content) && (content as { displayOnly?: unknown }).displayOnly === true;

/** The row to store for a locally composed reply. A real assistant text block only when the last stored row is already an assistant message. */
export function summaryRow(lastRole: "user" | "assistant" | null, text: string): { role: "assistant"; content: unknown; displayText: string } {
  return lastRole === "assistant"
    ? { role: "assistant", content: [{ type: "text", text }], displayText: text }
    : { role: "assistant", content: DISPLAY_ONLY_CONTENT, displayText: text };
}

const asBlocks = (content: unknown): unknown[] => (typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : []);
const isToolResultBlock = (b: unknown) => typeof b === "object" && b !== null && (b as Block).type === "tool_result";

/** Consecutive same-role messages combine into one turn (the API does the same); in a user turn, tool_result blocks must come first. */
function join(a: ApiMessage, b: ApiMessage): ApiMessage {
  const blocks = [...asBlocks(a.content), ...asBlocks(b.content)];
  return { role: a.role, content: a.role === "user" ? [...blocks.filter(isToolResultBlock), ...blocks.filter((x) => !isToolResultBlock(x))] : blocks };
}

export function toApiMessages(rows: readonly StoredMessage[]): ApiMessage[] {
  const out: ApiMessage[] = [];
  for (const r of rows) {
    if (isDisplayOnly(r.content)) continue;
    // An assistant message with no content is rejected by the API; an older stored one is simply left out.
    if (r.role === "assistant" && (r.content === "" || (Array.isArray(r.content) && r.content.length === 0))) continue;
    const next: ApiMessage = { role: r.role, content: r.role === "assistant" ? replayAssistantContent(r.content) : r.content };
    const prev = out[out.length - 1];
    if (prev && prev.role === next.role) out[out.length - 1] = join(prev, next);
    else out.push(next);
  }
  return out;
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

/** Names of the tools the latest completed turn called (its assistant rows, back to the user's message). */
export function recentToolNames(rows: readonly StoredMessage[]): string[] {
  const names: string[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]!;
    if (r.role === "user" && !isToolResultMessage(r.content)) break;
    if (r.role === "assistant" && Array.isArray(r.content)) {
      for (const b of r.content as Block[]) if (b && b.type === "tool_use" && typeof b.name === "string") names.push(b.name);
    }
  }
  return names;
}
