"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { SeriesBlock } from "@/modules/analytics";
import { BarSeriesChart, LineSeriesChart } from "./charts";
import { dataLine, fmtSigned, metricValue, trendText } from "./format";

const LABEL = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

/**
 * One metric: headline value, "n of N days with data", gated trend wording, optional previous-period comparison,
 * and the chart (dots + 7-day line for readings, bars for daily amounts). Gaps stay gaps.
 */
export function MetricCard({
  block,
  href,
  showRolling = false,
  note,
  className = "",
}: {
  block: SeriesBlock;
  /** Deep-dive link; omit for blocks without one. */
  href?: string;
  showRolling?: boolean;
  note?: React.ReactNode;
  className?: string;
}) {
  const { metric, unit, dp, n, N } = block;
  const headline =
    block.kind === "line" ? (block.latest ? { value: block.latest.value, caption: "latest" } : null) : block.avg !== null ? { value: block.avg, caption: "daily average" } : null;
  const cmp = block.comparison;
  const summary = `${block.label}. ${dataLine(n, N)}.${block.avg !== null ? ` Average ${metricValue(metric, block.avg, dp, unit)}.` : ""} ${trendText(block.trend)}.`;

  return (
    <section aria-label={block.label} className={`rounded-[12px] border border-border bg-card p-4 ${className}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={LABEL}>{block.label}</h3>
          {headline ? (
            <p className="mt-1 font-display text-[26px] leading-tight tabular-nums">
              {metricValue(metric, headline.value, dp, unit)}
              <span className="ml-2 font-sans text-[12px] text-muted-foreground">{headline.caption}</span>
            </p>
          ) : (
            <p className="mt-1 text-[14px] text-muted-foreground">No data in this period</p>
          )}
        </div>
        {href && (
          <Link
            href={href}
            aria-label={`${block.label} details`}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </Link>
        )}
      </header>

      <p className="mt-1 text-[12.5px] text-muted-foreground tabular-nums">
        {dataLine(n, N)} · {trendText(block.trend)}
      </p>
      {cmp && (
        <p className="text-[12.5px] text-muted-foreground tabular-nums">
          {cmp.previousAvg === null || block.avg === null
            ? `Previous period: ${dataLine(cmp.previousN, N)}, nothing to compare.`
            : `Previous period average ${metricValue(metric, cmp.previousAvg, dp, unit)} (${cmp.change === null ? "" : fmtSigned(cmp.change, dp)}${cmp.changePct === null ? "" : `, ${fmtSigned(cmp.changePct, 1)}%`}), ${dataLine(cmp.previousN, N)}.`}
        </p>
      )}

      <div className="mt-3">
        {n === 0 ? (
          <p className="rounded-md bg-muted/50 px-3 py-6 text-center text-[13px] text-muted-foreground">Nothing logged in this period.</p>
        ) : block.kind === "line" ? (
          <LineSeriesChart points={block.points} metric={metric} unit={unit} dp={dp} band={block.band} summary={summary} showRolling={showRolling} />
        ) : (
          <BarSeriesChart points={block.points} metric={metric} unit={unit} dp={dp} band={block.band} summary={summary} />
        )}
      </div>
      {note && <div className="mt-2 text-[12.5px] text-muted-foreground">{note}</div>}
    </section>
  );
}

/** "Within target on 4 of 7 days with data" for a block that carries a hit rate. */
export function hitNote(block: SeriesBlock, noun: string): string | null {
  const h = block.hit;
  if (!h) return null;
  if (h.of === 0) return h.noTarget > 0 ? `No ${noun} target set, so there is nothing to compare with.` : null;
  const parts = [`${noun} on target on ${h.hit} of ${h.of} ${h.of === 1 ? "day" : "days"} with data`];
  if (h.below > 0) parts.push(`${h.below} below`);
  if (h.above > 0) parts.push(`${h.above} above`);
  return `${parts.join(" · ")}.`;
}
