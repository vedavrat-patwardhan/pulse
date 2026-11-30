import { ZodError } from "zod";
import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { buildExport, exportInputFromSearchParams } from "@/modules/export";
import { ensureProfile } from "@/modules/profile/application/ensure-profile";

// Same default as src/lib/get-ctx.ts (route handlers can't use getCtx: it redirects instead of returning 401).
const DEFAULT_TZ = "Asia/Kolkata";

const json = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });

/** Downloads the signed-in user's own data as JSON, or one CSV table. See docs/api.md#export. */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return json(401, "unauthorized", "Sign in to export your data.");
  await ensureProfile(user.id);
  const settings = await db.userSettings.findUnique({ where: { userId: user.id }, select: { timezone: true } });
  const ctx = { userId: user.id, tz: settings?.timezone ?? DEFAULT_TZ };

  try {
    const result = await buildExport(ctx, exportInputFromSearchParams(new URL(request.url).searchParams));
    return new Response(result.stream, {
      headers: {
        "Content-Type": result.contentType,
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      return json(400, "invalid_request", issue?.message ?? "Invalid request.");
    }
    console.error("[export] failed", err);
    return json(500, "internal_error", "Something went wrong. Please try again.");
  }
}
