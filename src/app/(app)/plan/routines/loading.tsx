import { RoutinesSkeleton } from "@/components/pulse/plan/plan-skeletons";

export default function Loading() {
  return (
    <div className="py-4 md:py-6">
      <RoutinesSkeleton />
    </div>
  );
}
