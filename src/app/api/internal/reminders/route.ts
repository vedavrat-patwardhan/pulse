import { createHash, timingSafeEqual } from "node:crypto";
import { getCronSecret } from "@/lib/env";
import { runReminderTick } from "@/modules/notifications";

function secretsMatch(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  // Hash first so the comparison is constant-time regardless of length.
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Called every 5 minutes by the scheduled Netlify function. Idempotent per 5-minute window. */
export async function POST(request: Request) {
  let expected: string;
  try {
    expected = getCronSecret();
  } catch {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!secretsMatch(request.headers.get("x-cron-secret"), expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runReminderTick(new Date());
    return Response.json(result);
  } catch {
    return Response.json({ error: "tick failed" }, { status: 500 });
  }
}
