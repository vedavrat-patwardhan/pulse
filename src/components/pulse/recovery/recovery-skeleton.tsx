import { Skeleton } from "@/components/skeleton";

/** Shaped like the check-in card, the trend and a few pain rows. */
export function RecoverySkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading recovery">
      <Skeleton width={160} height={28} />
      <Skeleton width={220} height={12} className="mt-3" />
      <div className="mt-8 rounded-[10px] border border-border bg-card p-5">
        <Skeleton width={120} height={12} />
        <Skeleton width="60%" height={20} className="mt-3" />
        <Skeleton width={120} height={44} className="mt-4" />
      </div>
      <Skeleton width={140} height={12} className="mt-8" />
      <Skeleton width="100%" height={48} className="mt-3" />
      <ul className="mt-8 divide-y divide-border border-t border-border">
        {Array.from({ length: 3 }, (_, i) => (
          <li key={i} className="space-y-2 py-4">
            <Skeleton width="45%" />
            <Skeleton width="30%" height={10} />
          </li>
        ))}
      </ul>
    </div>
  );
}
