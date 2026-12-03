import { z } from "zod";
import { getConversationTranscript, listConversationHistory } from "@/modules/assistant/application/conversations";
import { routeCtx, unauthorized } from "../guard";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const ctx = await routeCtx();
  if (!ctx) return unauthorized();
  const id = new URL(request.url).searchParams.get("id");
  if (id === null) return Response.json(await listConversationHistory(ctx), { headers });
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Invalid conversation" }, { headers, status: 400 });
  const data = await getConversationTranscript(ctx, id);
  return Response.json(data, { headers, status: data.conversationId ? 200 : 404 });
}
