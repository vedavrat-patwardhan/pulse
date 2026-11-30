import type { Metadata } from "next";
import { Suspense } from "react";
import { MeHeader } from "@/components/pulse/me/me-header";
import { UsageView, type UsageViewData } from "@/components/pulse/tempo/usage-view";
import { Skeleton } from "@/components/skeleton";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getQuotaStatus, getUsage } from "@/modules/assistant";

export const metadata: Metadata = { title: "Tempo usage", robots: { index: false, follow: false } };

async function UsageContent() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const monthStart = today.slice(0, 7) + "-01";
  const from30 = addDays(today, -29);
  const [report, quota] = await Promise.all([getUsage(ctx, { from: monthStart < from30 ? monthStart : from30, to: today }), getQuotaStatus(ctx)]);

  const byDay = new Map(report.days.map((d) => [d.date, d]));
  const days = Array.from({ length: 30 }, (_, i) => {
    const date = addDays(from30, i);
    return { date, usd: byDay.get(date)?.costUsd ?? 0 };
  });
  const monthDays = report.days.filter((d) => d.date >= monthStart);
  const data: UsageViewData = {
    tz: ctx.tz,
    usdInr: report.usdInr,
    days,
    month: { usd: monthDays.reduce((a, d) => a + d.costUsd, 0), estimate: monthDays.some((d) => d.estimate) },
    today: { usd: byDay.get(today)?.costUsd ?? 0, calls: byDay.get(today)?.calls ?? 0 },
    turns: report.turns.map((t) => ({
      id: t.id,
      at: t.at.toISOString(),
      prompt: t.prompt,
      tools: t.tools,
      tiers: t.tiers,
      tokens: t.uncachedInputTokens + t.cacheReadTokens + t.cacheWriteTokens + t.outputTokens,
      usd: t.costUsd,
      estimate: t.estimate,
      unpriced: t.unpriced,
    })),
    quota,
  };
  return <UsageView data={data} />;
}

export default function TempoUsagePage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Tempo usage" description="What Tempo's replies cost, and today's limits." />
      <div className="mt-6">
        <Suspense fallback={<Skeleton width="100%" height={320} />}>
          <UsageContent />
        </Suspense>
      </div>
    </div>
  );
}
