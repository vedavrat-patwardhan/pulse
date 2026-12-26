import { z } from "zod";
import { getUser, ensureProfileOnce } from "@/lib/auth";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { offerPulse, phoneHandoff, phoneStatus, readHandoff } from "@/modules/gym/live";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return json({ error: "Sign in to Pulse." }, 401);
  if (request.headers.get("x-pulse-player") !== "1" || request.headers.get("sec-fetch-site") === "cross-site")
    return json({ error: "Invalid request." }, 403);
  const { tz, onboardedAt } = await ensureProfileOnce(user.id);
  if (!onboardedAt) return json({ error: "Complete onboarding." }, 403);
  const ctx = { userId: user.id, tz };
  try {
    const text = await request.text();
    if (text.length > 16384) return json({ error: "Workout too large." }, 413);
    const body = JSON.parse(text);
    const { action, id } = z.object({ action: z.enum(["offer", "status", "cancel"]), id: z.uuid() }).parse(body);
    if (action === "offer") return json(await offerPulse(ctx, body));
    const live = await readHandoff(ctx);
    if (!live?.pulse || live.workoutId !== id) return json({ status: "none" });
    if (action === "cancel") return json(await phoneHandoff(ctx, body));
    return json(phoneStatus(live));
  } catch (error) {
    if (error instanceof InvalidInputError) return json({ error: error.message }, 400);
    if (error instanceof NotFoundError || error instanceof SyntaxError || error instanceof z.ZodError)
      return json({ error: "Refresh your session and try again." }, 400);
    throw error;
  }
}
