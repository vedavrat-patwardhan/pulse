import { connection } from "next/server";
import { getAnthropicKey } from "@/lib/env";
import { getLatestConversation } from "@/modules/assistant";
import { routeCtx, unauthorized } from "../../guard";

/** The recent conversation as the UI shows it: text, photo counts and receipts. Never raw content blocks. */
export async function GET() {
  await connection();
  const ctx = await routeCtx();
  if (!ctx) return unauthorized();
  const result = await getLatestConversation(ctx);
  return Response.json({ ...result, configured: getAnthropicKey() !== null }, { headers: { "Cache-Control": "no-store" } });
}
