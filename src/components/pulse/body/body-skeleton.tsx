import { Skeleton } from "@/components/skeleton";

/** Page title, tab bar, the weight card, two list blocks and a chart, while /me/body loads. */
export function BodySkeleton() {
  return (
    <div className="py-4 md:py-6" role="status" aria-label="Loading body metrics">
      <Skeleton width={120} height={28} />
      <Skeleton width={260} height={14} className="mt-3" />
      <div className="mt-6 flex gap-6 border-b border-border pb-3">
        <Skeleton width={64} height={16} />
        <Skeleton width={96} height={16} />
        <Skeleton width={56} height={16} />
      </div>
      <div className="mt-6 flex justify-end">
        <Skeleton shape="block" width={120} height={44} />
      </div>
      <div className="mt-6 border-t border-border pt-4">
        <Skeleton width={70} height={12} />
        <Skeleton width={180} height={44} className="mt-3" />
        <Skeleton width={140} height={12} className="mt-3" />
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Skeleton height={36} />
          <Skeleton height={36} />
          <Skeleton height={36} />
        </div>
      </div>
      {[0, 1].map((b) => (
        <ul key={b} className="mt-8 divide-y divide-border border-y border-border">
          {Array.from({ length: 3 }, (_, i) => (
            <li key={i} className="flex items-center justify-between py-3">
              <div className="space-y-2">
                <Skeleton width={120} />
                <Skeleton width={80} height={10} />
              </div>
              <Skeleton width={72} height={22} />
            </li>
          ))}
        </ul>
      ))}
      <Skeleton shape="block" height={224} className="mt-8" />
    </div>
  );
}
