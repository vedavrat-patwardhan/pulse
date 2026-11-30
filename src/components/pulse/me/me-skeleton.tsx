import { Skeleton } from "@/components/skeleton";

function Rows({ count }: { count: number }) {
  return (
    <ul className="mt-3 divide-y divide-border border-y border-border">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex min-h-14 items-center justify-between gap-3 py-3">
          <div className="flex-1 space-y-2">
            <Skeleton width="35%" />
            <Skeleton width="60%" height={10} />
          </div>
          <Skeleton width={12} height={12} />
        </li>
      ))}
    </ul>
  );
}

/** Shaped like the Me hub body: profile line, then grouped rows. */
export function MeSkeleton() {
  return (
    <div role="status" aria-label="Loading profile" className="space-y-8">
      <div className="flex items-center gap-3">
        <Skeleton shape="circle" width={48} />
        <div className="flex-1 space-y-2">
          <Skeleton width="50%" />
          <Skeleton width="35%" height={10} />
        </div>
      </div>
      <div>
        <Skeleton width={60} height={10} />
        <Rows count={4} />
      </div>
      <div>
        <Skeleton width={70} height={10} />
        <Rows count={4} />
      </div>
    </div>
  );
}

export function MePageSkeleton() {
  return (
    <div className="py-4 md:py-6">
      <Skeleton width={80} height={28} />
      <div className="mt-6">
        <MeSkeleton />
      </div>
    </div>
  );
}
