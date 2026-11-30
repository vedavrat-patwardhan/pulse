import { after, connection } from "next/server";
import {
  BusyError,
  ImageError,
  NotConfiguredError,
  QuotaError,
  chatBodySchema,
  encodeEvent,
  getAnthropicClient,
  prepareChat,
  purgeExpiredConversations,
} from "@/modules/assistant";
import { MAX_BODY_BYTES, PURGE_SAMPLE_RATE } from "@/modules/assistant/domain/constants";
import { checkJsonRequest, routeCtx, unauthorized } from "../guard";

// Netlify runs route handlers as serverless functions with an execution time limit, so a turn is kept short
// (effort low, at most 8 tool rounds, no new model call after 14 s, aborted at 22 s) and text is streamed from the first token.
export const maxDuration = 60;

const json = (body: unknown, status: number, headers?: HeadersInit) => Response.json(body, { status, headers });

export async function POST(request: Request) {
  await connection();
  const rejected = checkJsonRequest(request);
  if (rejected) return rejected;
  const ctx = await routeCtx();
  if (!ctx) return unauthorized();

  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return json({ error: "payload too large" }, 413);
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: "payload too large" }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const parsed = chatBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: "invalid request", detail: parsed.error.issues[0]?.message }, 400);

  let prepared;
  try {
    prepared = await prepareChat(ctx, parsed.data, { client: getAnthropicClient() });
  } catch (err) {
    if (err instanceof NotConfiguredError) return json({ error: "not_configured", message: err.message }, 503);
    if (err instanceof QuotaError) return json({ error: "rate_limited", kind: err.kind, message: err.message, retryAfterSec: err.retryAfterSec }, 429, { "Retry-After": String(err.retryAfterSec) });
    if (err instanceof ImageError) return json({ error: "invalid_image", message: err.message }, 400);
    if (err instanceof BusyError) return json({ error: "busy", message: err.message }, 409);
    console.error("[tempo] chat failed before streaming:", err instanceof Error ? err.name : "unknown");
    return json({ error: "failed", message: "Tempo couldn't start that. Please try again." }, 500);
  }

  // Housekeeping on ~1% of requests: expired conversations and their Anthropic files.
  if (Math.random() < PURGE_SAMPLE_RATE) {
    after(() => purgeExpiredConversations(getAnthropicClient()).catch(() => undefined));
  }

  const encoder = new TextEncoder();
  const events = prepared.run(request.signal);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await events.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(encodeEvent(value)));
      } catch {
        controller.close();
      }
    },
    async cancel() {
      await events.return();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
