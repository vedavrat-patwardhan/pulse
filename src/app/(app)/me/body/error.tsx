"use client";

import { EmptyState } from "@/components/empty-state";

export default function BodyError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="py-4 md:py-6">
      <EmptyState
        scene="offline"
        title="Couldn't load your body data"
        description="Nothing was changed. Check your connection and try again."
        action={{ label: "Try again", onAction: reset }}
        className="mt-8"
      />
    </div>
  );
}
