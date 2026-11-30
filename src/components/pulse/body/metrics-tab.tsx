"use client";

import { Pencil, Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { getSeriesAction } from "@/app/(app)/me/body/actions";
import { Alert } from "@/components/alert";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { SegmentedControl } from "@/components/segmented-control";
import { Skeleton } from "@/components/skeleton";
import { isEstimateSource, METRIC_LABEL, type MetricType } from "@/modules/metrics/domain/metrics";
import type { MetricOverview, MetricSeries } from "@/modules/metrics/application/metrics";
import {
  COMPOSITION_ORDER,
  dateLabel,
  fmtMetric,
  fmtSigned,
  metricDp,
  metricUnitLabel,
  NO_TREND_LINE,
  RANGE_OPTIONS,
  rangeBounds,
  rollingLine,
  seriesSummary,
  sourceLabel,
  toChartPoints,
  toLocalParts,
  trendLine,
  VITAL_ORDER,
  WEIGHT_TYPE,
  type RangeKey,
} from "./body-model";
import { MetricSheet, type EditableMetric } from "./metric-sheet";
import { SeriesChart } from "./series-chart";
import { useKeyedData } from "./use-body-data";

type Props = {
  overview: MetricOverview[];
  tz: string;
  today: string;
  /** The server-rendered series for weight over the default range, so the first paint has a chart. */
  seed: { key: string; data: MetricSeries };
};

const BTN = "min-h-11";
const DEFAULT_RANGE: RangeKey = "90d";
const MAX_ENTRIES = 10;

export const seriesKey = (type: MetricType, range: RangeKey) => `${type}:${range}`;

export function MetricsTab({ overview, tz, today, seed }: Props) {
  const byType = useMemo(() => new Map(overview.map((o) => [o.type, o])), [overview]);
  const [selected, setSelected] = useState<MetricType>(WEIGHT_TYPE);
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);
  const [sheet, setSheet] = useState<{ nonce: number; open: boolean; entry: EditableMetric | null }>({ nonce: 0, open: false, entry: null });

  const { from, to } = rangeBounds(range, today);
  const load = useCallback(() => getSeriesAction({ type: selected, from, to }), [selected, from, to]);
  const series = useKeyedData<MetricSeries>(seriesKey(selected, range), load, seed);

  const openSheet = (entry: EditableMetric | null) => setSheet((s) => ({ nonce: s.nonce + 1, open: true, entry }));

  const weight = byType.get(WEIGHT_TYPE);
  const sel = byType.get(selected);
  const unit = sel?.latest.unit ?? series.data?.unit ?? "";
  const points = useMemo(() => toChartPoints(series.data?.points ?? []), [series.data]);
  const format = (v: number) => fmtMetric(selected, v, unit || "kg");
  const summary = seriesSummary({ label: METRIC_LABEL[selected], points, from, to, tz, format });

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <Button className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={() => openSheet(null)}>
          Add entry
        </Button>
      </div>

      <WeightCard overview={weight} tz={tz} selected={selected === WEIGHT_TYPE} onSelect={() => setSelected(WEIGHT_TYPE)} />

      <section aria-labelledby="comp-h">
        <h2 id="comp-h" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Body composition
        </h2>
        <MetricRows types={COMPOSITION_ORDER} byType={byType} tz={tz} selected={selected} onSelect={setSelected} />
        <p className="mt-2 text-xs text-muted-foreground">Readings from scales and watches are estimates and can vary with hydration and time of day.</p>
      </section>

      <section aria-labelledby="vitals-h">
        <h2 id="vitals-h" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Heart and fitness
        </h2>
        <MetricRows types={VITAL_ORDER} byType={byType} tz={tz} selected={selected} onSelect={setSelected} />
      </section>

      <section aria-labelledby="chart-h" className="border-t border-border pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="chart-h" className="text-base font-medium">
            {METRIC_LABEL[selected]} over time
          </h2>
          <SegmentedControl
            label="Chart range"
            size="lg"
            value={range}
            onValueChange={(v) => setRange(v as RangeKey)}
            options={RANGE_OPTIONS.map((r) => ({ value: r.value, label: r.label }))}
          />
        </div>

        <div className="mt-4">
          {series.error && (
            <Alert tone="danger" title="Couldn't load this chart" action={<Button size="sm" variant="secondary" className={BTN} onClick={series.reload}>Try again</Button>}>
              {series.error}
            </Alert>
          )}
          {!series.error && series.loading && <Skeleton shape="block" height={224} />}
          {!series.error && !series.loading && points.length === 0 && (
            <EmptyState
              scene="chart"
              title={`No ${METRIC_LABEL[selected].toLowerCase()} entries in this range`}
              description="Add an entry to start the chart."
              action={<Button className={BTN} onClick={() => openSheet(null)}>Add entry</Button>}
            />
          )}
          {!series.error && !series.loading && points.length > 0 && (
            <>
              <SeriesChart points={points} from={from} to={to} tz={tz} format={format} showRolling summary={summary} />
              <p className="mt-2 text-xs text-muted-foreground">{summary}</p>
              <p className="mt-1 text-xs text-muted-foreground">Dots are single entries. The line is the 7-day average and appears only where there are at least 4 entries in the week; days without entries are left empty.</p>
            </>
          )}
        </div>

        <p className="mt-4 text-sm">{sel ? trendLine(sel.trend, selected, sel.latest.unit) : NO_TREND_LINE}</p>

        <Entries
          type={selected}
          unit={unit}
          points={series.data?.points ?? []}
          tz={tz}
          onEdit={(p) =>
            openSheet({ id: p.id, version: p.version, type: selected, value: p.value, measuredAt: p.at, source: p.source, notes: p.notes })
          }
        />
      </section>

      <p className="text-xs text-muted-foreground">PULSE is a personal wellness tool, not medical advice.</p>

      <MetricSheet
        key={sheet.nonce}
        open={sheet.open}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        tz={tz}
        today={today}
        entry={sheet.entry}
        defaultType={selected}
        onDone={series.reload}
      />
    </div>
  );
}

function SourceTag({ type, source }: { type: MetricType; source: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      {sourceLabel(source)}
      {isEstimateSource(type, source) && (
        <Badge size="sm" tone={type === "vo2max" ? "primary" : "warning"} outline>
          {type === "vo2max" ? "Watch estimate" : "Estimate"}
        </Badge>
      )}
    </span>
  );
}

function Delta({ label, change, unit, type, none }: { label: string; change: number | null; unit: string; type: MetricType; none: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium tabular-nums">
        {change === null ? (
          <span className="text-muted-foreground" title={none}>
            {"—"}
          </span>
        ) : (
          `${fmtSigned(change, metricDp(type))} ${metricUnitLabel(type, unit)}`
        )}
      </dd>
      {change === null && <dd className="text-xs text-muted-foreground">{none}</dd>}
    </div>
  );
}

function WeightCard({ overview, tz, selected, onSelect }: { overview: MetricOverview | undefined; tz: string; selected: boolean; onSelect: () => void }) {
  if (!overview) {
    return (
      <section aria-labelledby="weight-h" className="border-t border-border pt-4">
        <h2 id="weight-h" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Weight
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">No weight entries yet. Add one to see your average and changes.</p>
      </section>
    );
  }
  const { latest } = overview;
  return (
    <section aria-labelledby="weight-h" className="border-t border-border pt-4">
      <div className="flex items-start justify-between gap-3">
        <h2 id="weight-h" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Weight
        </h2>
        <Button variant={selected ? "secondary" : "ghost"} className="min-h-11" onClick={onSelect} aria-pressed={selected}>
          {selected ? "Charted below" : "Show chart"}
        </Button>
      </div>
      <p className="font-display text-5xl tabular-nums leading-none">{fmtMetric("weight", latest.value, latest.unit)}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        <span>{dateLabel(latest.measuredAt, tz)}</span>
        <span aria-hidden>{"·"}</span>
        <SourceTag type="weight" source={latest.source} />
      </p>
      <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-muted-foreground">7-day average</dt>
          <dd className="mt-0.5 text-sm font-medium tabular-nums">
            {overview.rolling7 === null ? <span className="text-muted-foreground">{rollingLine(null, "weight", latest.unit)}</span> : rollingLine(overview.rolling7, "weight", latest.unit)}
          </dd>
        </div>
        <Delta label="vs 30+ days ago" change={overview.vs30d?.change ?? null} unit={latest.unit} type="weight" none="No entry from 30+ days ago yet" />
        <Delta label="Since you started" change={overview.sinceBaseline?.change ?? null} unit={latest.unit} type="weight" none="Only one entry so far" />
      </dl>
      <p className="mt-4 text-sm">{trendLine(overview.trend, "weight", latest.unit)}</p>
    </section>
  );
}

function MetricRows({
  types,
  byType,
  tz,
  selected,
  onSelect,
}: {
  types: MetricType[];
  byType: Map<MetricType, MetricOverview>;
  tz: string;
  selected: MetricType;
  onSelect: (t: MetricType) => void;
}) {
  return (
    <ul className="mt-2 divide-y divide-border border-y border-border">
      {types.map((type) => {
        const o = byType.get(type);
        const active = selected === type;
        return (
          <li key={type}>
            <button
              type="button"
              disabled={!o}
              aria-pressed={active}
              onClick={() => onSelect(type)}
              className={`flex min-h-11 w-full items-center justify-between gap-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default ${active ? "bg-muted/60" : ""}`}
            >
              <span className="min-w-0">
                <span className="block text-sm">{METRIC_LABEL[type]}</span>
                {o ? (
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{dateLabel(o.latest.measuredAt, tz)}</span>
                    <SourceTag type={type} source={o.latest.source} />
                  </span>
                ) : (
                  <span className="block text-xs text-muted-foreground">No entries yet</span>
                )}
              </span>
              <span className="font-display text-xl tabular-nums">{o ? fmtMetric(type, o.latest.value, o.latest.unit) : "—"}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function Entries({
  type,
  unit,
  points,
  tz,
  onEdit,
}: {
  type: MetricType;
  unit: string;
  points: MetricSeries["points"];
  tz: string;
  onEdit: (p: MetricSeries["points"][number]) => void;
}) {
  if (points.length === 0) return null;
  const recent = [...points].reverse().slice(0, MAX_ENTRIES);
  return (
    <div className="mt-6">
      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Recent entries</h3>
      <ul className="mt-2 divide-y divide-border border-y border-border">
        {recent.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="text-sm tabular-nums">
                <span className="font-medium">{fmtMetric(type, p.value, unit || "kg")}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {dateLabel(p.at, tz)} {toLocalParts(p.at, tz).time}
                </span>
              </p>
              <SourceTag type={type} source={p.source} />
              {p.notes && <p className="truncate text-xs text-muted-foreground">{p.notes}</p>}
            </div>
            <Button variant="ghost" className="min-h-11 min-w-11" aria-label={`Edit entry from ${dateLabel(p.at, tz)}`} icon={<Pencil aria-hidden className="size-4" />} onClick={() => onEdit(p)} />
          </li>
        ))}
      </ul>
      {points.length > MAX_ENTRIES && <p className="mt-2 text-xs text-muted-foreground">Showing the latest {MAX_ENTRIES} of {points.length} in this range.</p>}
    </div>
  );
}
