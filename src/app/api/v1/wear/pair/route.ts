import { connection } from "next/server";
import { hashIp, clientIp } from "@/modules/api-access/application/access-log";
import { incrementWindow } from "@/modules/api-access/infrastructure/access-repository";
import { MINUTE_MS, windowStart } from "@/modules/api-access/domain/rate-limit";
import { pairingSchema, redeemPairingCode } from "@/modules/wear/device";

const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export async function POST(request: Request) {
  await connection();
  const invalid = () => Response.json({ error: "Enter a valid pairing code." }, { headers, status: 400 });
  if (Number(request.headers.get("content-length")) > 256 || !request.body) return invalid();
  const reader = request.body.getReader();
  let len = 0;
  let input = "";
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      len += value.length;
      if (len > 256) return invalid();
      input += decoder.decode(value, { stream: true });
    }
    input += decoder.decode();
  } catch {
    return invalid();
  } finally {
    await reader.cancel().catch(() => undefined);
  }

  let json: unknown;
  try { json = JSON.parse(input); } catch { return invalid(); }
  const parsed = pairingSchema.safeParse(json);
  if (!parsed.success) return invalid();

  try {
    const now = new Date();
    const start = windowStart(now, MINUTE_MS);
    const ip = hashIp(clientIp(request.headers)) ?? "unknown";
    const global = await incrementWindow("wear:pair:global", start);
    if (global > 120 || (await incrementWindow(`wear:pair:${ip}`, start)) > 12) {
      return Response.json({ error: "Too many attempts. Try again in a minute." }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
    }
    const device = await redeemPairingCode(parsed.data.code, now);
    if (!device) return Response.json({ error: "This pairing code is invalid, expired or already used." }, { headers, status: 401 });
    return Response.json(device, { headers });
  } catch (error) {
    console.error("[wear] pairing failed", error instanceof Error ? error.name : "unknown");
    return Response.json({ error: "Couldn’t connect the watch. Try again." }, { headers, status: 500 });
  }
}
