import { EmptyState } from "@/components/empty-state";

export default function RoutineNotFound() {
  return (
    <div className="py-4 md:py-6">
      <EmptyState
        scene="search"
        title="That routine doesn't exist"
        description="It may have been deleted. Your other routines are still there."
        secondaryAction={{ label: "Back to routines", href: "/plan/routines" }}
        className="mt-8"
      />
    </div>
  );
}
