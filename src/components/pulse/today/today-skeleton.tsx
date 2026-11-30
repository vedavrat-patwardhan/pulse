import { Skeleton } from "@/components/skeleton";

/** Shaped like the Now card followed by six timeline rows. */
export function TodaySkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading today">
      <Skeleton width={200} height={28} />
      <Skeleton width={140} height={12} className="mt-3" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <div className="space-y-8">
          <div className="rounded-[10px] border border-border bg-card p-5">
            <Skeleton width={48} height={10} />
            <Skeleton width="55%" height={28} className="mt-3" />
            <Skeleton width="40%" height={12} className="mt-3" />
            <Skeleton width={160} height={36} className="mt-4" />
            <div className="mt-5 flex gap-2">
              <Skeleton width={96} height={44} />
              <Skeleton width={110} height={44} />
            </div>
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="flex items-center gap-3 py-4">
                <Skeleton width={40} height={12} />
                <div className="flex-1 space-y-2">
                  <Skeleton width="55%" />
                  <Skeleton width="30%" height={10} />
                </div>
                <Skeleton width={72} height={12} />
              </li>
            ))}
          </ul>
        </div>
        <Skeleton width="100%" height={220} className="hidden lg:block" />
      </div>
    </div>
  );
}
