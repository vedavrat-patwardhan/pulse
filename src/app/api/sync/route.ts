import { revalidatePath } from "next/cache";
import { getUser } from "@/lib/auth";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ensureProfile } from "@/modules/profile/application/ensure-profile";
import { applyOps, syncRequestSchema, type SyncResponse } from "@/modules/sync";

// Same default as src/lib/get-ctx.ts (route handlers can't use getCtx: it redirects instead of returning 401).
const DEFAULT_TZ = "Asia/Kolkata";

const UNSIGNED = () => Response.json({ error: "unauthorized" }, { status: 401 });

async function routeCtx(): Promise<(Ctx & { email: string | null }) | null> {
  const user = await getUser();
  if (!user) return null;
  await ensureProfile(user.id);
  const settings = await db.userSettings.findUnique({ where: { userId: user.id }, select: { timezone: true } });
  return { userId: user.id, tz: settings?.timezone ?? DEFAULT_TZ, email: user.email };
}

/** Who the session belongs to. The offline queue tags ops with this so a different user never sends them. */
export async function GET() {
  const user = await getUser();
  if (!user) return UNSIGNED();
  return Response.json({ userId: user.id });
}

const MAX_SYNC_BODY_BYTES = 1024 * 1024;

/** CSRF guard: JSON only, and the browser must say the request is same-origin. */
function checkSyncRequest(request: Request): Response | null {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "unsupported media type" }, { status: 415 });
  }
  const origin = request.headers.get("origin");
  const sameOrigin = origin ? origin === new URL(request.url).origin : request.headers.get("sec-fetch-site") === "same-origin";
  if (!sameOrigin) return Response.json({ error: "forbidden" }, { status: 403 });
  return null;
}

/** Applies a batch of offline ops in order. Each is idempotent by opId (see modules/sync). */
export async function POST(request: Request) {
  const rejected = checkSyncRequest(request);
  if (rejected) return rejected;
  const ctx = await routeCtx();
  if (!ctx) return UNSIGNED();

  if (Number(request.headers.get("content-length") ?? 0) > MAX_SYNC_BODY_BYTES) {
    return Response.json({ error: "payload too large" }, { status: 413 });
  }
  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_SYNC_BODY_BYTES) return Response.json({ error: "payload too large" }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  const parsed = syncRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid request", detail: parsed.error.issues[0]?.message }, { status: 400 });
  }

  const results = await applyOps({ userId: ctx.userId, tz: ctx.tz }, parsed.data.ops);
  if (results.some((r) => r.status === "applied")) {
    for (const p of ["/today", "/plan", "/nutrition", "/train", "/me"]) revalidatePath(p);
  }
  const response: SyncResponse = { userId: ctx.userId, results };
  return Response.json(response);
}
