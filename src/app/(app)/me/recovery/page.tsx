import type { Metadata } from "next";
import { Suspense } from "react";
import { RecoverySkeleton } from "@/components/pulse/recovery/recovery-skeleton";
import { RecoveryView, type TrendView } from "@/components/pulse/recovery/recovery-view";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getCheckIn, getPainWarnings, getRecoveryRange, listPain } from "@/modules/recovery";

export const metadata: Metadata = { title: "Recovery", robots: { index: false, follow: false } };

// Auth and the user's timezone are request data: read inside <Suspense>.
async function RecoveryContent() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const [checkIn, range, warnings, pain] = await Promise.all([
    getCheckIn(ctx, today),
    getRecoveryRange(ctx, { from: addDays(today, -6), to: today }),
    getPainWarnings(ctx),
    listPain(ctx, { includeResolved: true, limit: 100 }),
  ]);

  const trend: TrendView =
    range.trend.status === "ok"
      ? {
          status: "ok",
          average: range.trend.average,
          points: range.trend.series.flatMap((value, i) =>
            value === null || !range.days[i] ? [] : [{ value, date: range.days[i].date }],
          ),
        }
      : { status: "not_enough_data", points: range.trend.points };

  return <RecoveryView today={today} checkIn={checkIn} trend={trend} warnings={warnings} pain={pain} />;
}

export default function RecoveryPage() {
  return (
    <Suspense fallback={<RecoverySkeleton />}>
      <RecoveryContent />
    </Suspense>
  );
}
