import { Skeleton } from "@/components/skeleton";

/** Shaped like the Sleep screen body: last-night card, chart, consistency. */
export function SleepSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-label="Loading sleep">
      <div className="border-t border-border pt-4">
        <Skeleton width={90} height={10} />
        <Skeleton width={160} height={44} className="mt-3" />
        <Skeleton width="55%" height={14} className="mt-4" />
        <Skeleton width="40%" height={12} className="mt-2" />
      </div>
      <div className="border-t border-border pt-4">
        <div className="flex items-center justify-between">
          <Skeleton width={70} height={10} />
          <Skeleton width={150} height={36} />
        </div>
        <Skeleton width="50%" height={14} className="mt-4" />
        <Skeleton width="100%" height={208} className="mt-3" />
      </div>
      <div className="border-t border-border pt-4">
        <Skeleton width={120} height={10} />
        <Skeleton width="70%" height={14} className="mt-3" />
        <Skeleton width="60%" height={14} className="mt-2" />
      </div>
    </div>
  );
}

/** Title block + body, for loading.tsx. */
export function SleepPageSkeleton() {
  return (
    <div className="py-4 md:py-6">
      <Skeleton width={160} height={28} />
      <Skeleton width={260} height={12} className="mt-3" />
      <div className="mt-6">
        <SleepSkeleton />
      </div>
    </div>
  );
}
