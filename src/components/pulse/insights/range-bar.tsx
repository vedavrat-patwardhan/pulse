"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Checkbox } from "@/components/checkbox";
import { DateRangePicker, type DateRange } from "@/components/date-range-picker";
import { SegmentedControl } from "@/components/segmented-control";
import { RANGE_OPTIONS, type RangeKey } from "./format";

const parse = (date: string) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const format = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type RangeState = { range: RangeKey; from: string; to: string; compare: boolean };

/** `?range=…&from=…&to=…&compare=1`; from/to only for a custom range. */
export function rangeQuery(s: RangeState, withCompare: boolean): string {
  const q = new URLSearchParams({ range: s.range });
  if (s.range === "custom") {
    q.set("from", s.from);
    q.set("to", s.to);
  }
  if (withCompare && s.compare) q.set("compare", "1");
  return `?${q.toString()}`;
}

/** The sticky range bar: segmented 7d/30d/90d/custom, a date-range picker for custom, and the compare switch. */
export function RangeBar({ state, today }: { state: RangeState; today: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (next: RangeState) => startTransition(() => router.push(`/insights${rangeQuery(next, true)}`, { scroll: false }));

  return (
    <div className="sticky top-0 z-10 -mx-4 border-b border-border bg-background/95 px-4 py-2 backdrop-blur md:-mx-6 md:px-6" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SegmentedControl
          label="Date range"
          size="md"
          options={RANGE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          value={state.range}
          onValueChange={(v) => go({ ...state, range: v as RangeKey })}
        />
        {state.range === "custom" && (
          <DateRangePicker
            value={{ start: parse(state.from), end: parse(state.to) }}
            max={parse(today)}
            presets={[]}
            align="start"
            onValueChange={(r: DateRange) => go({ ...state, range: "custom", from: format(r.start), to: format(r.end) })}
          />
        )}
        <Checkbox label="Compare to previous period" checked={state.compare} onCheckedChange={(on) => go({ ...state, compare: on })} />
      </div>
    </div>
  );
}
