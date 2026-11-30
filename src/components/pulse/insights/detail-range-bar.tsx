"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SegmentedControl } from "@/components/segmented-control";
import { DETAIL_RANGES, type DetailRange } from "./detail-ranges";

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
