import { Skeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <div className="py-4 md:py-6">
      <Skeleton width={160} height={28} />
      <Skeleton width="100%" height={320} className="mt-6" />
    </div>
  );
}
