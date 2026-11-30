"use client";

import { Pencil, Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { getSeriesAction } from "@/app/(app)/me/body/actions";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { SegmentedControl } from "@/components/segmented-control";
import { Skeleton } from "@/components/skeleton";
import { measurementKey, MEASUREMENT_SITES, type MeasurementSiteKey } from "@/modules/metrics/domain/metrics";
import { fromCm, type LengthUnit } from "@/modules/metrics/domain/units";
import type { MeasurementOverview, MetricSeries } from "@/modules/metrics/application/metrics";
import { dateLabel, fmtLength, fmtNumber, fmtSigned, RANGE_OPTIONS, rangeBounds, seriesSummary, siteLabel, toChartPoints, toLocalParts, type RangeKey } from "./body-model";
import { ComparePanel } from "./compare-panel";
import { MeasurementSheet, type EditableMeasurement } from "./measurement-sheet";
import { SeriesChart } from "./series-chart";
import { useKeyedData } from "./use-body-data";

type Props = {
  overview: MeasurementOverview[];
  tz: string;
  today: string;
  lengthUnit: LengthUnit;
};

const BTN = "min-h-11";
const MAX_ENTRIES = 10;
/** Nothing selected: an empty, already-"loaded" series so no request is made. */
const IDLE_SEED: { key: string; data: MetricSeries } = { key: "none", data: { kind: "measurement", unit: "cm", points: [] } };

function sortRows(rows: MeasurementOverview[]) {
  const order = (r: MeasurementOverview) => MEASUREMENT_SITES.indexOf(r.site as MeasurementSiteKey) * 3 + (r.side === "right" ? 1 : 0);
  return [...rows].sort((a, b) => order(a) - order(b));
}

export function MeasurementsTab({ overview, tz, today, lengthUnit }: Props) {
  const rows = useMemo(() => sortRows(overview), [overview]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [range, setRange] = useState<RangeKey>("1y");
  const [sheet, setSheet] = useState<{ nonce: number; open: boolean; entry: EditableMeasurement | null }>({ nonce: 0, open: false, entry: null });

  const selected = rows.find((r) => measurementKey(r.site, r.side) === selectedKey) ?? null;
  const { from, to } = rangeBounds(range, today);
  const load = useCallback(
    () => getSeriesAction(selected ? { site: selected.site as MeasurementSiteKey, side: selected.side, from, to } : { site: "chest", from, to }),
    [selected, from, to],
  );
  const series = useKeyedData<MetricSeries>(selected ? `${selectedKey}:${range}` : "none", load, IDLE_SEED);

  const openSheet = (entry: EditableMeasurement | null) => setSheet((s) => ({ nonce: s.nonce + 1, open: true, entry }));
  const points = useMemo(() => toChartPoints(series.data?.points ?? [], (cm) => fromCm(cm, lengthUnit)), [series.data, lengthUnit]);
  const format = (v: number) => `${fmtNumber(v, 1)} ${lengthUnit}`;
  const label = selected ? siteLabel(selected.site, selected.side) : "";

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <Button className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={() => openSheet(null)}>
          Add measurement
        </Button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          scene="inbox"
          title="No measurements yet"
          description="Add your first one to track changes from a baseline."
          action={<Button className={BTN} onClick={() => openSheet(null)}>Add measurement</Button>}
        />
      ) : (
        <section aria-labelledby="meas-h">
          <h2 id="meas-h" className="sr-only">
            Latest measurements
          </h2>
          <div role="row" className="hidden grid-cols-[1.4fr_1fr_1fr_1.2fr] gap-3 border-b border-border pb-2 text-xs text-muted-foreground sm:grid">
            <span>Site</span>
            <span>Latest</span>
            <span>Date</span>
            <span>Change since first entry</span>
          </div>
          <ul className="divide-y divide-border border-b border-border sm:border-t-0">
            {rows.map((r) => {
              const key = measurementKey(r.site, r.side);
              const active = key === selectedKey;
              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedKey(active ? null : key)}
                    className={`grid min-h-11 w-full grid-cols-2 items-center gap-x-3 gap-y-0.5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[1.4fr_1fr_1fr_1.2fr] ${active ? "bg-muted/60" : ""}`}
                  >
                    <span className="text-sm">{siteLabel(r.site, r.side)}</span>
                    <span className="font-display text-lg tabular-nums sm:text-base">{fmtLength(r.latest.valueCm, lengthUnit)}</span>
                    <span className="text-xs text-muted-foreground">{dateLabel(r.latest.measuredAt, tz)}</span>
                    <span className="text-sm tabular-nums">
                      {r.deltaCm === null ? (
                        <span className="text-xs text-muted-foreground">{"—"} only one entry</span>
                      ) : (
                        `${fmtSigned(fromCm(r.deltaCm, lengthUnit), 1)} ${lengthUnit}`
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Select a row to see its chart and entries. Changes are measured from your first entry for that site.</p>
        </section>
      )}

      {selected && (
        <section aria-labelledby="site-h" className="border-t border-border pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="site-h" className="text-base font-medium">
              {label} over time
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
              <p className="text-sm text-muted-foreground">No entries for {label.toLowerCase()} in this range.</p>
            )}
            {!series.error && !series.loading && points.length > 0 && (
              <>
                <SeriesChart points={points} from={from} to={to} tz={tz} format={format} showRolling={false} summary={seriesSummary({ label, points, from, to, tz, format })} />
                <p className="mt-2 text-xs text-muted-foreground">{seriesSummary({ label, points, from, to, tz, format })}</p>
              </>
            )}
          </div>
          {(series.data?.points.length ?? 0) > 0 && (
            <div className="mt-6">
              <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Recent entries</h3>
              <ul className="mt-2 divide-y divide-border border-y border-border">
                {[...(series.data?.points ?? [])].reverse().slice(0, MAX_ENTRIES).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                    <p className="text-sm tabular-nums">
                      <span className="font-medium">{fmtLength(p.value, lengthUnit)}</span>
                      <span className="text-muted-foreground">
                        {" · "}
                        {dateLabel(p.at, tz)} {toLocalParts(p.at, tz).time}
                      </span>
                    </p>
                    <Button
                      variant="ghost"
                      className="min-h-11 min-w-11"
                      aria-label={`Edit entry from ${dateLabel(p.at, tz)}`}
                      icon={<Pencil aria-hidden className="size-4" />}
                      onClick={() =>
                        openSheet({ id: p.id, version: p.version, site: selected.site, side: selected.side, valueCm: p.value, measuredAt: p.at, source: p.source, notes: p.notes })
                      }
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {rows.length > 0 && <ComparePanel tz={tz} today={today} lengthUnit={lengthUnit} />}

      <p className="text-xs text-muted-foreground">PULSE is a personal wellness tool, not medical advice.</p>

      <MeasurementSheet
        key={sheet.nonce}
        open={sheet.open}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        tz={tz}
        today={today}
        lengthUnit={lengthUnit}
        entry={sheet.entry}
        defaultSite={selected ? { site: selected.site, side: selected.side } : undefined}
        onDone={series.reload}
      />
    </div>
  );
}
