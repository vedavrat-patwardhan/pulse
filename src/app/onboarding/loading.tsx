import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading" className="py-2">
      <Skeleton width={140} height={12} />
      <Skeleton width="100%" height={4} className="mt-3" />
      <Skeleton width={220} height={30} className="mt-6" />
      <div className="mt-8 space-y-4">
        <Skeleton width="100%" height={36} />
        <Skeleton width="100%" height={36} />
        <Skeleton width="100%" height={36} />
      </div>
    </div>
  );
}
