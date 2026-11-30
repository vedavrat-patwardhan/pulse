import Link from "next/link";
import type { MetricEntry } from "@/modules/analytics";
import { dayMonth } from "../me/date-label";
import { metricValue } from "./format";

/** Entries, newest first, each linking to the screen that owns (and edits) it. */
export function EntriesTable({
  metric,
  unit,
  dp,
  entries,
  editLabel,
}: {
  metric: string;
  unit: string;
  dp: number;
  entries: MetricEntry[];
  editLabel: string;
}) {
  if (entries.length === 0) return <p className="text-[14px] text-muted-foreground">No entries in this range.</p>;
  return (
    <div className="overflow-x-auto rounded-[12px] border border-border">
      <table className="w-full min-w-[420px] border-collapse text-left text-[14px]">
        <caption className="sr-only">Entries, newest first</caption>
        <thead className="bg-muted/40 text-[12px] tracking-wide text-muted-foreground uppercase">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Date</th>
            <th scope="col" className="px-3 py-2 font-medium">Value</th>
            <th scope="col" className="px-3 py-2 font-medium">Source</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-card">
          {entries.map((e) => (
            <tr key={e.key}>
              <td className="px-3 py-2 tabular-nums">
                {dayMonth(e.date)}
                {e.time ? <span className="ml-2 text-muted-foreground">{e.time}</span> : null}
              </td>
              <td className="px-3 py-2 tabular-nums">{metricValue(metric, e.value, dp, unit)}</td>
              <td className="px-3 py-2 text-muted-foreground">{e.source}</td>
              <td className="px-3 py-2 text-right">
                <Link href={e.href} className="inline-flex min-h-11 items-center px-2 font-medium text-primary">
                  {editLabel}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
