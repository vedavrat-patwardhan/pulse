import type { Ctx } from "@/lib/context";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ensureProfile } from "@/modules/profile/application/ensure-profile";

// Shared by the assistant route handlers (a plain module, not a route: it exports no HTTP methods).

const DEFAULT_TZ = "Asia/Kolkata";

export const unauthorized = () => Response.json({ error: "unauthorized" }, { status: 401 });

/** Same pattern as /api/sync: the verified session user plus their timezone, or null. */
export async function routeCtx(): Promise<Ctx | null> {
  const user = await getUser();
  if (!user) return null;
  await ensureProfile(user.id);
  const settings = await db.userSettings.findUnique({ where: { userId: user.id }, select: { timezone: true } });
  return { userId: user.id, tz: settings?.timezone ?? DEFAULT_TZ };
}

/** CSRF guard: JSON only, and the browser must say the request is same-origin. */
export function checkJsonRequest(request: Request): Response | null {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "unsupported media type" }, { status: 415 });
  }
  const origin = request.headers.get("origin");
  const sameOrigin = origin ? origin === new URL(request.url).origin : request.headers.get("sec-fetch-site") === "same-origin";
  if (!sameOrigin) return Response.json({ error: "forbidden" }, { status: 403 });
  return null;
}
