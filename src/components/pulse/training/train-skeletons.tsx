import { Skeleton } from "@/components/skeleton";

export function TrainSkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading training">
      <Skeleton width={120} height={28} />
      <Skeleton width={220} height={12} className="mt-3" />
      <div className="mt-8 rounded-[10px] border border-border bg-card p-5">
        <Skeleton width={72} height={10} />
        <Skeleton width="50%" height={28} className="mt-3" />
        <Skeleton width="35%" height={12} className="mt-3" />
        <Skeleton width={130} height={44} className="mt-5" />
      </div>
      <ul className="mt-8 divide-y divide-border border-t border-border">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="flex items-center gap-3 py-4">
            <Skeleton width={44} height={12} />
            <div className="flex-1 space-y-2">
              <Skeleton width="45%" />
              <Skeleton width="30%" height={10} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A full-screen session while it loads. */
export function SessionSkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading session">
      <Skeleton width="60%" height={24} />
      <div className="mt-4 flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} width={96} height={36} />
        ))}
      </div>
      <div className="mt-6 rounded-[10px] border border-border bg-card p-5">
        <Skeleton width="45%" height={22} />
        <Skeleton width="60%" height={12} className="mt-3" />
        <Skeleton width="50%" height={12} className="mt-2" />
        <Skeleton height={48} shape="block" className="mt-5" />
        <Skeleton height={48} shape="block" className="mt-3" />
      </div>
    </div>
  );
}
