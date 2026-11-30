import "server-only";
import Anthropic, { type Uploadable } from "@anthropic-ai/sdk";
import type {
  BetaMessage,
  BetaRawMessageStreamEvent,
  MessageCreateParamsBase,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { getAnthropicKey } from "@/lib/env";

// The only place that builds a real Anthropic client. Server only: never import the SDK in a client component.

/** The slice of the SDK the chat uses. Tests pass a scripted fake with the same shape. */
export type MessageStreamLike = AsyncIterable<BetaRawMessageStreamEvent> & {
  finalMessage(): Promise<BetaMessage>;
  abort(): void;
};

export type AnthropicLike = {
  beta: {
    messages: {
      stream(params: MessageCreateParamsBase, options?: { signal?: AbortSignal }): MessageStreamLike;
    };
  };
  files: {
    upload(params: { file: Uploadable; expires_in_seconds?: number }): PromiseLike<{ id: string }>;
    delete(fileId: string): PromiseLike<unknown>;
  };
};

let cached: Anthropic | undefined;

/** Null when ANTHROPIC_API_KEY is not set: Tempo then says it isn't set up yet, and nothing crashes. */
export function getAnthropicClient(): AnthropicLike | null {
  const apiKey = getAnthropicKey();
  if (!apiKey) return null;
  // The SDK retries 429/5xx twice with backoff. A turn is short, so stop waiting after 90 s.
  cached ??= new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });
  return cached as unknown as AnthropicLike;
}
