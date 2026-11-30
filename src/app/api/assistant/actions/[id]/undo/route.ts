import { connection } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { UndoRefusedError, undoAction } from "@/modules/assistant";
import { checkJsonRequest, routeCtx, unauthorized } from "../../../guard";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await connection();
  const rejected = checkJsonRequest(request);
  if (rejected) return rejected;
  const ctx = await routeCtx();
  if (!ctx) return unauthorized();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "not found" }, { status: 404 });
  try {
    const result = await undoAction(ctx, id);
    for (const p of ["/today", "/plan", "/nutrition", "/me"]) revalidatePath(p);
    return Response.json(result);
  } catch (err) {
    if (err instanceof NotFoundError) return Response.json({ error: "not found" }, { status: 404 });
    if (err instanceof UndoRefusedError) return Response.json({ error: "conflict", message: err.message }, { status: 409 });
    if (err instanceof InvalidInputError) return Response.json({ error: "invalid", message: err.message }, { status: 400 });
    console.error("[tempo] undo failed:", err instanceof Error ? err.name : "unknown");
    return Response.json({ error: "failed", message: "I couldn't undo that. Please try again." }, { status: 500 });
  }
}
