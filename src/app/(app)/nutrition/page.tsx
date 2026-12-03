import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { longDateLabel } from "@/components/pulse/today/activity-model";
import { NutritionDayView } from "@/components/pulse/nutrition/nutrition-day";
import { NutritionDayNav } from "@/components/pulse/nutrition/nutrition-day-nav";
import { NutritionSkeleton } from "@/components/pulse/nutrition/nutrition-skeleton";
import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { getNutritionDay } from "@/modules/nutrition";

export const metadata: Metadata = { title: "Nutrition" };
export const unstable_dynamicStaleTime = 60;

type SearchParams = Promise<{ date?: string | string[] }>;

// Auth, the user's timezone and ?date= are request data: read inside <Suspense>.
async function NutritionContent({ searchParams }: { searchParams: SearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, getAppCtx()]);
  const today = todayIn(ctx.tz);
  const requested = Array.isArray(params.date) ? params.date[0] : params.date;
  const date = isLocalDate(requested) ? requested : today;
  const day = getNutritionDay(ctx, { localDate: date });

  return (
    <div className="py-4 md:py-6">
      <PageHeader
        title="Nutrition"
        description={`${longDateLabel(date)}${date === today ? " · today" : date < today ? " · a past day" : " · an upcoming day"}`}
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <NutritionDayNav date={date} today={today} />
        <nav aria-label="Nutrition sections" className="flex gap-1 text-[13.5px] font-medium text-primary">
          <Link href="/nutrition/foods" className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">
            Foods and recipes
          </Link>
          <Link href="/nutrition/water" className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">
            Water history
          </Link>
        </nav>
      </div>
      <div className="mt-6">
        <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading nutrition…</p>}>
          <NutritionNumbers request={day} tz={ctx.tz} />
        </Suspense>
      </div>
    </div>
  );
}

async function NutritionNumbers({ request, tz }: { request: ReturnType<typeof getNutritionDay>; tz: string }) {
  return <NutritionDayView day={await request} tz={tz} />;
}

export default function NutritionPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<NutritionSkeleton />}>
      <NutritionContent searchParams={searchParams} />
    </Suspense>
  );
}
