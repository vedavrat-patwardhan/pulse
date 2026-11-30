import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { NutritionSkeleton } from "@/components/pulse/nutrition/nutrition-skeleton";
import { WaterHistoryView } from "@/components/pulse/nutrition/water-history";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { getNutritionDay, getWaterHistory } from "@/modules/nutrition";

export const metadata: Metadata = { title: "Water history" };

async function WaterContent() {
  const ctx = await getAppCtx();
  const [history, today] = await Promise.all([
    getWaterHistory(ctx, { days: 30 }),
    getNutritionDay(ctx, { localDate: todayIn(ctx.tz) }),
  ]);
  return (
    <div className="mx-auto max-w-3xl py-4 md:py-6">
      <PageHeader
        title="Water history"
        description="The last 30 days. Days without logs are gaps, not zero."
        breadcrumbs={[{ label: "Nutrition", href: "/nutrition" }]}
      />
      <div className="mt-6">
        <WaterHistoryView history={history} logs={today.water.logs} targetMl={today.water.targetMl} tz={ctx.tz} />
      </div>
    </div>
  );
}

export default function WaterPage() {
  return (
    <Suspense fallback={<NutritionSkeleton label="Loading water history" />}>
      <WaterContent />
    </Suspense>
  );
}
