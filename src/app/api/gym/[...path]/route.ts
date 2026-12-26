import { phoneHandoff, phoneStatus, readHandoff } from "@/modules/gym/live";
import { InvalidInputError } from "@/lib/errors";
import { ZodError } from "zod";
import { ensureProfileOnce, getUser } from "@/lib/auth";
import { importChoices, readGym, saveGym } from "@/modules/gym/store";

type Params = { params: Promise<{ path: string[] }> };
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

async function identity(req: Request, bootstrap = false) {
  const user = await getUser();
  if (!user) return json({ error: "Sign in to Pulse" }, 401);
  const owner = req.headers.get("x-gym-owner");
  if ((!bootstrap || owner !== null) && owner !== user.id) return json({ error: "Pulse account changed" }, 403);
  const { tz, onboardedAt } = await ensureProfileOnce(user.id);
  if (!onboardedAt) return json({ error: "Complete onboarding" }, 403);
  return { userId: user.id, tz };
}

export async function GET(req: Request, { params }: Params) {
  const path = (await params).path.join("/");
  const ctx = await identity(req, path === "me");
  if (ctx instanceof Response) return ctx;
  if (path === "me") return json({ user: { id: ctx.userId, name: "Pulse" } });
  if (path === "live") return json(phoneStatus(await readHandoff(ctx)));
  if (path === "history") return json(await importChoices(ctx));
  if (path === "config") return json({ signed_in: true, allow_guest: false, invite_only: true, coach: null });
  if (path === "data" || path === "data/rev") {
    const data = await readGym(ctx);
    return json(path === "data" ? data : { rev: data.rev, wid: data.wid });
  }
  return json({ error: "Not available in Pulse" }, 404);
}

export async function PUT(req: Request, { params }: Params) {
  if ((await params).path.join("/") !== "data") return json({ error: "Unknown path" }, 404);
  if (req.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Invalid origin" }, 403);
  const ctx = await identity(req);
  if (ctx instanceof Response) return ctx;
  if (!req.body || !req.headers.get("content-type")?.startsWith("application/json"))
    return json({ error: "Expected JSON" }, 415);
  const reader = req.body.getReader();
  const buffers: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    size += next.value.length;
    if (size > 4_000_000) {
      await reader.cancel();
      return json({ error: "Gym storage limit exceeded" }, 413);
    }
    buffers.push(next.value);
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(buffers).toString("utf8"), (k, v) => {
      if (
        k === "__proto__" ||
        k === "constructor" ||
        k === "prototype" ||
        k.includes("\0") ||
        (typeof v === "string" && v.includes("\0"))
      )
        throw Error();
      return v;
    });
  } catch {
    return json({ error: "invalid json" }, 400);
  }
  const result = await saveGym(ctx, data);
  return json(result.body, result.status);
}

export async function POST(req: Request, { params }: Params) {
  if ((await params).path.join("/") !== "live") return json({ error: "Unknown path" }, 404);
  if (req.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Invalid origin" }, 403);
  const ctx = await identity(req);
  if (ctx instanceof Response) return ctx;
  try {
    const raw = await req.text();
    if (raw.length > 1024) return json({ error: "Too large" }, 413);
    return json(await phoneHandoff(ctx, JSON.parse(raw)));
  } catch (e) {
    if (e instanceof InvalidInputError) return json({ error: e.message }, 400);
    if (e instanceof ZodError || e instanceof SyntaxError) return json({ error: "Invalid transfer" }, 400);
    throw e;
  }
}
