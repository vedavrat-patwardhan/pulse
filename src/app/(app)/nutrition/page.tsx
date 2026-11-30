import type { Metadata } from "next";
import { PageStub } from "@/components/pulse/page-stub";

export const metadata: Metadata = { title: "Nutrition" };

export default function NutritionPage() {
  return (
    <PageStub
      title="Nutrition"
      emptyTitle="Nutrition arrives in a coming phase"
      emptyDescription="Meals, water and targets will live here."
    />
  );
}
