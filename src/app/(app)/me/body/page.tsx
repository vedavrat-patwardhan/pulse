import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { BodySkeleton } from "@/components/pulse/body/body-skeleton";
import { BodyView } from "@/components/pulse/body/body-view";
import { rangeBounds } from "@/components/pulse/body/body-model";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { getBodyOverview, getMetricSeries } from "@/modules/metrics";
import { getSettings } from "@/modules/profile/application/settings";

export const metadata: Metadata = { title: "Body", robots: { index: false, follow: false } };

// Auth and the user's timezone are request data: read inside <Suspense>.
async function BodyContent() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const { from, to } = rangeBounds("90d", today);

  const [overview, weight, settings] = await Promise.all([
    getBodyOverview(ctx),
    getMetricSeries(ctx, { type: "weight", from, to }),
    getSettings(ctx).catch(() => null),
  ]);
  const prefs = settings?.unitPrefs as { length?: string } | null | undefined;
  const lengthUnit = prefs?.length === "in" ? "in" : "cm";

  return (
    <div className="motion-fade py-4 md:py-6">
      <PageHeader title="Body" description="Weight, composition, measurements and private progress photos." />
      <div className="mt-6">
        <BodyView overview={overview} tz={ctx.tz} today={today} lengthUnit={lengthUnit} weightSeed={{ key: "weight:90d", data: weight }} />
      </div>
    </div>
  );
}

export default function BodyPage() {
  return (
    <Suspense fallback={<BodySkeleton />}>
      <BodyContent />
    </Suspense>
  );
}
