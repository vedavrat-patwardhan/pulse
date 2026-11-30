import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { LogPanel } from "@/components/pulse/nutrition/log-panel";
import { NutritionSkeleton } from "@/components/pulse/nutrition/nutrition-skeleton";
import { longDateLabel } from "@/components/pulse/today/activity-model";
import { getAppCtx } from "@/lib/get-ctx";
import { addDays, isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { MEAL_LABEL, MEAL_TYPES, type MealType } from "@/modules/nutrition/domain/nutrition";
import { getMealSummary, listFavourites, listRecipes, listSavedMeals, recentFoods } from "@/modules/nutrition";

export const metadata: Metadata = { title: "Log food" };

type Params = Promise<{ meal: string }>;
type SearchParams = Promise<{ date?: string | string[] }>;

async function LogContent({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ meal }, query] = await Promise.all([params, searchParams]);
  if (!(MEAL_TYPES as readonly string[]).includes(meal)) notFound();
  const type = meal as MealType;
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const requested = Array.isArray(query.date) ? query.date[0] : query.date;
  const date = isLocalDate(requested) ? requested : today;
  const backHref = date === today ? "/nutrition" : `/nutrition?date=${date}`;

  const [recent, favourites, savedMeals, recipes, yesterday, current] = await Promise.all([
    recentFoods(ctx, { limit: 12 }),
    listFavourites(ctx),
    listSavedMeals(ctx),
    listRecipes(ctx),
    getMealSummary(ctx, { localDate: addDays(date, -1), type }),
    getMealSummary(ctx, { localDate: date, type }),
  ]);

  return (
    <div className="mx-auto max-w-2xl py-4 md:py-6">
      <PageHeader
        title={`Log ${MEAL_LABEL[type].toLowerCase()}`}
        description={longDateLabel(date)}
        breadcrumbs={[{ label: "Nutrition", href: backHref }]}
      />
      <div className="mt-6">
        <LogPanel
          meal={type}
          date={date}
          backHref={backHref}
          recent={recent}
          favourites={favourites}
          savedMeals={savedMeals}
          recipes={recipes}
          yesterday={yesterday.count > 0 ? { count: yesterday.count, kcal: yesterday.kcal } : null}
          current={{ mealId: current.mealId, count: current.count }}
        />
      </div>
    </div>
  );
}

export default function LogPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<NutritionSkeleton label="Loading food log" />}>
      <LogContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
