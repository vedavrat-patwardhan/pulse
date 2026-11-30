import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div className="py-4 md:py-6">
      <Skeleton width={160} height={28} />
      <Skeleton width={260} height={12} className="mt-3" />
      <div className="mt-6 space-y-8" role="status" aria-label="Loading export options">
        <Skeleton width="100%" height={320} />
        <Skeleton width="100%" height={80} />
      </div>
    </div>
  );
}
