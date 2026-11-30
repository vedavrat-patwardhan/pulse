import { Skeleton } from "@/components/skeleton";

/** Shaped like the day view: calories and meters beside a meals list. */
export function NutritionSkeleton({ label = "Loading nutrition" }: { label?: string }) {
  return (
    <div className="py-4 md:py-6" role="status" aria-label={label}>
      <Skeleton width={180} height={28} />
      <Skeleton width={120} height={12} className="mt-3" />
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
        <ul className="space-y-6">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} className="space-y-3 border-b border-border pb-4">
              <Skeleton width={110} height={12} />
              <Skeleton width="60%" />
              <Skeleton width="35%" height={10} />
            </li>
          ))}
        </ul>
        <div className="space-y-4">
          <Skeleton width={200} height={36} />
          <Skeleton width="100%" height={120} />
          <Skeleton width="100%" height={176} />
        </div>
      </div>
    </div>
  );
}
