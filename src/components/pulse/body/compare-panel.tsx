"use client";

import { useState } from "react";
import { compareAction } from "@/app/(app)/me/body/actions";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { addDays } from "@/lib/local-date";
import { fromCm, type LengthUnit } from "@/modules/metrics/domain/units";
import type { Measurement, MeasurementComparison } from "@/modules/metrics/application/metrics";
import { dateLabel, fmtLength, fmtSigned, localDateLabel, siteLabel } from "./body-model";
import { useBodyRunner } from "./use-body-data";

type Props = { tz: string; today: string; lengthUnit: LengthUnit };
type Result = { dateA: string; dateB: string; rows: MeasurementComparison[] };

const BTN = "min-h-11";

/** "A vs B": the latest measurement at or before each date, per site, with the change between them. */
export function ComparePanel({ tz, today, lengthUnit }: Props) {
  const run = useBodyRunner();
  const [dateA, setDateA] = useState<string | null>(addDays(today, -30));
  const [dateB, setDateB] = useState<string | null>(today);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  const compare = async () => {
    if (!dateA || !dateB) return;
    setBusy(true);
    const rows = await run(() => compareAction({ dateA, dateB }));
    setBusy(false);
    if (rows) setResult({ dateA, dateB, rows: rows.filter((r) => r.a || r.b) });
  };

  return (
    <section aria-labelledby="compare-h" className="border-t border-border pt-6">
      <h2 id="compare-h" className="text-base font-medium">
        Compare two dates
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Shows your latest measurement on or before each date.</p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <DatePicker label="Date A" value={dateA} onValueChange={setDateA} max={today} />
        <DatePicker label="Date B" value={dateB} onValueChange={setDateB} max={today} />
        <Button className={BTN} onClick={compare} loading={busy} disabled={!dateA || !dateB}>
          Compare
        </Button>
      </div>

      {result && (
        <div className="mt-4" aria-live="polite">
          {result.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No measurements on or before these dates.</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {result.rows.map((r) => (
                <li key={`${r.site}:${r.side ?? ""}`} className="py-3">
                  <p className="text-sm font-medium">{siteLabel(r.site, r.side)}</p>
                  <div className="mt-1 grid grid-cols-3 gap-2 text-sm tabular-nums">
                    <Side label={`A · ${localDateLabel(result.dateA)}`} m={r.a} tz={tz} unit={lengthUnit} />
                    <Side label={`B · ${localDateLabel(result.dateB)}`} m={r.b} tz={tz} unit={lengthUnit} />
                    <div>
                      <p className="text-xs text-muted-foreground">Change A to B</p>
                      <p className="font-medium">{r.deltaCm === null ? "—" : `${fmtSigned(fromCm(r.deltaCm, lengthUnit), 1)} ${lengthUnit}`}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function Side({ label, m, tz, unit }: { label: string; m: Measurement | null; tz: string; unit: LengthUnit }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      {m ? (
        <>
          <p className="font-medium">{fmtLength(m.valueCm, unit)}</p>
          <p className="text-xs text-muted-foreground">measured {dateLabel(m.measuredAt, tz)}</p>
        </>
      ) : (
        <p className="text-muted-foreground">No entry yet</p>
      )}
    </div>
  );
}
