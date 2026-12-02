import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { loadToday } from "@/components/pulse/today/load-today";

export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  if (!isLocalDate(date)) return Response.json({ error: "Invalid date" }, { status: 400 });
  const ctx = await getAppCtx();
  return Response.json(await loadToday(ctx, date), { headers: { "Cache-Control": "private, no-store" } });
}
