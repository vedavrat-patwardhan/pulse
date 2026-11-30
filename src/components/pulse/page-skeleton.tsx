import { Skeleton } from "@/components/skeleton";

/** A header followed by a list of rows, while a page loads. */
export function PageSkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading">
      <Skeleton width={180} height={28} />
      <Skeleton width={120} height={12} className="mt-3" />
      <ul className="mt-8 divide-y divide-border border-t border-border">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="flex items-center gap-3 py-4">
            <Skeleton shape="circle" width={32} />
            <div className="flex-1 space-y-2">
              <Skeleton width="60%" />
              <Skeleton width="35%" height={10} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
