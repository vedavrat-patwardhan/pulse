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
  const exercises = await listExercises(ctx, { limit: 500 });
  return (
    <div className="py-4 md:py-6">
      <TrainHeader title="Library" tab="library" description="Exercises, yoga poses, mobility and gentle breathing practices" />
      <div className="mt-6">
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
