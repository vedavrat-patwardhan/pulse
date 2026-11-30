import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { FoodsManager } from "@/components/pulse/nutrition/foods-manager";
import { NutritionSkeleton } from "@/components/pulse/nutrition/nutrition-skeleton";
import { getAppCtx } from "@/lib/get-ctx";
import { listCustomFoods, listFavourites, listRecipes, listSavedMeals } from "@/modules/nutrition";

export const metadata: Metadata = { title: "Foods and recipes" };

async function FoodsContent() {
  const ctx = await getAppCtx();
  const [customFoods, recipes, savedMeals, favourites] = await Promise.all([
    listCustomFoods(ctx),
    listRecipes(ctx),
    listSavedMeals(ctx),
    listFavourites(ctx),
  ]);
  return (
    <div className="mx-auto max-w-3xl py-4 md:py-6">
      <PageHeader
        title="Foods and recipes"
        description="Your own foods, recipes, saved meals and favourites."
        breadcrumbs={[{ label: "Nutrition", href: "/nutrition" }]}
      />
      <div className="mt-6">
        <FoodsManager customFoods={customFoods} recipes={recipes} savedMeals={savedMeals} favourites={favourites} />
      </div>
    </div>
  );
}

export default function FoodsPage() {
  return (
    <Suspense fallback={<NutritionSkeleton label="Loading foods" />}>
      <FoodsContent />
    </Suspense>
  );
}
