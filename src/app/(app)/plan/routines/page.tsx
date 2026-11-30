import type { Metadata } from "next";
import { Suspense } from "react";
import { PlanHeader } from "@/components/pulse/plan/plan-header";
import { recurrenceSummary } from "@/components/pulse/plan/plan-logic";
import { RoutinesSkeleton } from "@/components/pulse/plan/plan-skeletons";
import { RoutinesList } from "@/components/pulse/plan/routines-list";
import { getAppCtx } from "@/lib/get-ctx";
import { listTemplates, parseRecurrence } from "@/modules/routine";

export const metadata: Metadata = { title: "Routines", robots: { index: false, follow: false } };

async function RoutinesContent() {
  const ctx = await getAppCtx();
  const templates = await listTemplates(ctx);
  return (
    <div className="motion-fade">
      <RoutinesList
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          summary: recurrenceSummary(parseRecurrence(t.recurrence)),
          itemCount: t.items.length,
          active: t.active,
          priority: t.priority,
          version: t.version,
        }))}
      />
    </div>
  );
}

export default function RoutinesPage() {
  return (
    <div className="py-4 md:py-6">
      <PlanHeader title="Plan" description="Your week, and the routines it's built from." tab="routines" />
      <Suspense fallback={<RoutinesSkeleton />}>
        <RoutinesContent />
      </Suspense>
    </div>
  );
}
