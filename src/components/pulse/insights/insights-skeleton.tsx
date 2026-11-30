import { Skeleton } from "@/components/skeleton";

/** Header, range bar and chart cards while Insights loads. */
export function InsightsSkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading">
      <Skeleton width={160} height={28} />
      <Skeleton width={260} height={12} className="mt-3" />
      <Skeleton height={36} width={280} className="mt-6" />
      <Skeleton shape="block" height={72} className="mt-4" />
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} shape="block" height={260} />
        ))}
      </div>
    </div>
  );
}
