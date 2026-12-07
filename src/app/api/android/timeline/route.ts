import { loadWidgetTimeline } from "@/components/pulse/today/load-widget-timeline";
import { ensureProfileOnce, getUser } from "@/lib/auth";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401, headers });
  const { tz, onboardedAt } = await ensureProfileOnce(user.id);
  if (!onboardedAt) return Response.json({ error: "onboarding_required" }, { status: 403, headers });
  return Response.json(await loadWidgetTimeline({ userId: user.id, tz }), { headers });
}
