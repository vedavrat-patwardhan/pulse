import { Skeleton } from "@/components/skeleton";

/** Shaped like the Steps screen body: today card, 30-day chart, note. */
export function StepsSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading steps">
      <div className="border-t border-border pt-4">
        <Skeleton width={60} height={10} />
        <Skeleton width={150} height={44} className="mt-3" />
        <Skeleton width="100%" height={6} className="mt-4" />
        <Skeleton width={90} height={12} className="mt-2" />
      </div>
      <div className="border-t border-border pt-4">
        <Skeleton width={110} height={10} />
        <Skeleton width="55%" height={14} className="mt-4" />
        <Skeleton width="100%" height={208} className="mt-3" />
      </div>
      <Skeleton width="70%" height={12} />
    </div>
  );
}

export function StepsPageSkeleton() {
  return (
    <div className="py-4 md:py-6">
      <Skeleton width={140} height={28} />
      <Skeleton width={240} height={12} className="mt-3" />
      <div className="mt-6">
        <StepsSkeleton />
      </div>
    </div>
  );
}
