"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SegmentedControl } from "@/components/segmented-control";

export const DETAIL_RANGES = [
  { value: "7d", label: "7d", days: 7 },
  { value: "30d", label: "30d", days: 30 },
  { value: "90d", label: "90d", days: 90 },
  { value: "1y", label: "1y", days: 365 },
] as const;
export type DetailRange = (typeof DETAIL_RANGES)[number]["value"];

export function DetailRangeBar({ metric, range }: { metric: string; range: DetailRange }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div aria-busy={pending}>
      <SegmentedControl
        label="Date range"
        size="md"
        options={DETAIL_RANGES.map((r) => ({ value: r.value, label: r.label }))}
        value={range}
        onValueChange={(v) => startTransition(() => router.push(`/insights/${metric}?range=${v}`, { scroll: false }))}
      />
    </div>
  );
}
