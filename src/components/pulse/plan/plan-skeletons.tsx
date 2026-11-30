import { Skeleton } from "@/components/skeleton";

/** The calendar card and the side list, while the week loads. */
export function WeekSkeleton() {
  return (
    <div className="mt-4" role="status" aria-label="Loading your week">
      <Skeleton width={120} height={28} />
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Skeleton shape="block" height={600} />
        <div className="space-y-4">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton width="45%" />
              <Skeleton width="30%" height={10} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Rows of routine templates, while the list loads. */
export function RoutinesSkeleton() {
  return (
    <div className="mt-6" role="status" aria-label="Loading your routines">
      <Skeleton width={140} height={32} />
      <ul className="mt-6 divide-y divide-border border-y border-border">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="flex items-center gap-4 py-4">
            <div className="flex-1 space-y-2">
              <Skeleton width="40%" />
              <Skeleton width="25%" height={10} />
            </div>
            <Skeleton width={36} height={20} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The editor: name, schedule and a few item rows. */
export function EditorSkeleton() {
  return (
    <div className="mt-6 space-y-6" role="status" aria-label="Loading the routine">
      <Skeleton width="50%" height={32} />
      <Skeleton width="35%" height={28} />
      <div className="space-y-3">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} shape="block" height={96} />
        ))}
      </div>
    </div>
  );
}
