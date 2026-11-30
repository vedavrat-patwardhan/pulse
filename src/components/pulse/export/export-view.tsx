"use client";

import { useMemo, useState } from "react";
import { Checkbox } from "@/components/checkbox";
import { DateRangePicker, type DateRange } from "@/components/date-range-picker";
import { SegmentedControl } from "@/components/segmented-control";
import { addDays } from "@/lib/local-date";
import { EXPORT_MODULES, MODULE_LABELS, tablesOf, type ExportModule } from "@/modules/export/domain/registry";
import { EXPORT_MAX_RANGE_DAYS } from "@/modules/export/schemas";
import { exportUrl, rangeDays, rangeFor, ymd, type ExportRange, type RangeChoice } from "./export-url";

const H2 = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";
const SECTION = "border-t border-border pt-4";
const LINK =
  "inline-flex h-9 items-center rounded-md border border-border bg-card px-3 text-[13px] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
const PRIMARY_LINK =
  "inline-flex h-11 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring";

const RANGE_OPTIONS = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "all", label: "All" },
  { value: "custom", label: "Custom" },
];

const humanize = (name: string) => name.replaceAll("_", " ");

/** Pick modules, a range and a format, then download. Downloads are plain links to /api/export. */
export function ExportView({ today }: { today: string }) {
  const [selected, setSelected] = useState<ReadonlySet<ExportModule>>(() => new Set(EXPORT_MODULES));
  const [choice, setChoice] = useState<RangeChoice>("30d");
  const [custom, setCustom] = useState<ExportRange>({ from: addDays(today, -29), to: today });
  const [format, setFormat] = useState<"json" | "csv">("json");

  const modules = useMemo(() => EXPORT_MODULES.filter((m) => selected.has(m)), [selected]);
  const range = rangeFor(choice, today, custom);
  const tooLong = range !== null && rangeDays(range) > EXPORT_MAX_RANGE_DAYS;
  const allOn = modules.length === EXPORT_MODULES.length;

  const toggle = (m: ExportModule, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(m);
      else next.delete(m);
      return next;
    });

  const pickerValue: DateRange | null = custom
    ? { start: new Date(`${custom.from}T00:00:00`), end: new Date(`${custom.to}T00:00:00`) }
    : null;

  return (
    <div className="space-y-8">
      <p className="max-w-prose text-[13.5px] leading-relaxed text-muted-foreground">
        This is your data and it is yours to keep. Download everything PULSE holds about you, or just some of it. Dates are written as
        YYYY-MM-DD and times as ISO 8601 UTC, each row keeps its ids so you can rebuild how things relate, and units are metric (kg, cm, ml, kcal, m,
        seconds).
      </p>

      <section aria-label="What to export" className={`${SECTION} space-y-3`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className={H2}>What to include</h2>
          <Checkbox
            size="sm"
            label="Select all"
            checked={allOn ? true : modules.length === 0 ? false : "mixed"}
            onCheckedChange={(on) => setSelected(on ? new Set(EXPORT_MODULES) : new Set())}
          />
        </div>
        <ul className="divide-y divide-border border-y border-border">
          {EXPORT_MODULES.map((m) => (
            <li key={m} className="py-3">
              <Checkbox
                checked={selected.has(m)}
                onCheckedChange={(on) => toggle(m, on)}
                label={MODULE_LABELS[m].label}
                description={MODULE_LABELS[m].description}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Range" className={`${SECTION} space-y-3`}>
        <h2 className={H2}>Range</h2>
        <SegmentedControl label="Range" options={RANGE_OPTIONS} value={choice} onValueChange={(v) => setChoice(v as RangeChoice)} />
        {choice === "custom" && (
          <DateRangePicker
            value={pickerValue}
            max={new Date(`${today}T00:00:00`)}
            presets={[]}
            onValueChange={(r) => setCustom({ from: ymd(r.start), to: ymd(r.end) })}
          />
        )}
        {tooLong && <p role="alert" className="text-[13px] text-destructive">A range can cover at most 3 years. Pick a shorter one, or choose All.</p>}
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          The range applies to logs and history. Things you set up, such as routines, programmes, recipes and custom foods, are always exported in full.
        </p>
      </section>

      <section aria-label="Format" className={`${SECTION} space-y-3`}>
        <h2 className={H2}>Format</h2>
        <SegmentedControl
          label="Format"
          options={[
            { value: "json", label: "JSON" },
            { value: "csv", label: "CSV" },
          ]}
          value={format}
          onValueChange={(v) => setFormat(v as "json" | "csv")}
        />
        <p className="text-[12.5px] leading-relaxed text-muted-foreground">
          {format === "json"
            ? "One file with everything you selected, including how rows relate to each other."
            : "One spreadsheet-ready file per table (UTF-8, opens in Excel). Download the ones you need below."}
        </p>
      </section>

      <section aria-label="Download" className={`${SECTION} space-y-3`}>
        <h2 className={H2}>Download</h2>
        {modules.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Pick at least one thing to include.</p>
        ) : format === "json" ? (
          <div>
            {tooLong ? (
              <span className="text-[13px] text-muted-foreground">Fix the range to download.</span>
            ) : (
              <a href={exportUrl({ modules, range, format: "json" })} download className={PRIMARY_LINK}>
                Download JSON
              </a>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {modules.map((m) => {
              const tables = tablesOf(m);
              return (
                <li key={m} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="text-[15px]">{MODULE_LABELS[m].label}</span>
                  <span className="flex flex-wrap gap-2">
                    {tooLong ? (
                      <span className="text-[13px] text-muted-foreground">Fix the range</span>
                    ) : (
                      tables.map((t) => (
                        <a
                          key={t.name}
                          href={exportUrl({ modules: [m], range, format: "csv", table: t.name })}
                          download
                          className={LINK}
                          aria-label={`Download ${humanize(t.name)} as CSV`}
                        >
                          {tables.length === 1 ? "Download CSV" : humanize(t.name)}
                        </a>
                      ))
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {modules.includes("photos") && (
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            Progress photos: only their details are exported here. Download the image files separately from the Body page.
          </p>
        )}
      </section>
    </div>
  );
}
