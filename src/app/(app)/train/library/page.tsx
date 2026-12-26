import type { Metadata } from "next";
import { Suspense } from "react";
import { LibraryBrowser } from "@/components/pulse/training/library-browser";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { getAppCtx } from "@/lib/get-ctx";
import { listExercises } from "@/modules/training";

export const metadata: Metadata = { title: "Exercise library" };

async function LibraryContent() {
  const ctx = await getAppCtx();
  const exercises = await listExercises(ctx, { limit: 51 });
  return (
    <div className="py-4 md:py-6">
      <TrainHeader title="Library" tab="library" description="Exercises, yoga poses, mobility and gentle breathing practices" />
      <div className="mt-6">
        <a href="/gym/index.html#/library" className="mb-5 flex min-h-14 items-center justify-between rounded-xl border border-border bg-card px-4 text-sm font-medium">
          Browse 5,632 gym exercises <span aria-hidden>↗</span>
        </a>
        <LibraryBrowser exercises={exercises} />
      </div>
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<TrainSkeleton />}>
      <LibraryContent />
    </Suspense>
  );
}
