"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { mutate } from "@/offline/mutate";
import { addMeasurementAction, deleteMeasurementAction, updateMeasurementAction } from "@/app/(app)/me/body/actions";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { Dialog } from "@/components/dialog";
import { Input } from "@/components/input";
import { SegmentedControl } from "@/components/segmented-control";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { Textarea } from "@/components/textarea";
import { TimePicker } from "@/components/time-picker";
import { MEASUREMENT_SITES, SIDED_SITES, SITE_LABEL, type MeasurementSiteKey } from "@/modules/metrics/domain/metrics";
import { cmToIn, fromCm, inToCm, round, toCm, type LengthUnit } from "@/modules/metrics/domain/units";
import { useMediaQuery } from "../today/use-clock";
import { parseNumber, toInstantIso, toLocalParts } from "./body-model";
import { useBodyRunner } from "./use-body-data";

/** An existing measurement being edited. */
export type EditableMeasurement = {
  id: string;
  version: number;
  site: string;
  side: "left" | "right" | null;
  valueCm: number;
  measuredAt: string;
  source: string;
  notes: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tz: string;
  today: string;
  /** The user's preferred length unit; the entry form starts in it. */
  lengthUnit: LengthUnit;
  /** null = a new measurement. */
  entry: EditableMeasurement | null;
  /** Pre-selects the site/side for a new measurement (e.g. the row being viewed). */
  defaultSite?: { site: string; side: "left" | "right" | null };
  onDone: () => void;
};

const BTN = "min-h-11";
const SITE_OPTIONS = MEASUREMENT_SITES.map((s) => ({ value: s, label: SITE_LABEL[s] }));
const MIN_CM = 5;
const MAX_CM = 400;

/** Add / edit / delete one body measurement. Mount with a fresh `key` each time it opens. */
export function MeasurementSheet({ open, onOpenChange, tz, today, lengthUnit, entry, defaultSite, onDone }: Props) {
  const desktop = useMediaQuery("(min-width: 768px)");
  const run = useBodyRunner();
  const [newId] = useState(() => uuidv7());
  const initial = toLocalParts(entry?.measuredAt ?? new Date().toISOString(), tz);
  const start = entry ?? (defaultSite ? { site: defaultSite.site, side: defaultSite.side } : null);

  const [site, setSite] = useState<string>(start?.site ?? "waist_navel");
  const [side, setSide] = useState<"left" | "right">(start?.side ?? "left");
  const [unit, setUnit] = useState<LengthUnit>(lengthUnit);
  const [value, setValue] = useState(entry ? String(round(fromCm(entry.valueCm, lengthUnit), 1)) : "");
  const [date, setDate] = useState<string | null>(initial.date);
  const [time, setTime] = useState<string | null>(initial.time);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const sided = SIDED_SITES.has(site);

  const changeUnit = (next: string) => {
    const u = next as LengthUnit;
    const n = parseNumber(value);
    if (n !== null && u !== unit) setValue(String(round(u === "in" ? cmToIn(n) : inToCm(n), 1)));
    setUnit(u);
    setError(null);
  };

  const save = async () => {
    const n = parseNumber(value);
    const cm = n === null ? null : toCm(n, unit);
    if (n === null || cm === null || cm < MIN_CM || cm > MAX_CM) {
      setError(`Enter a length between ${round(fromCm(MIN_CM, unit), 0)} and ${round(fromCm(MAX_CM, unit), 0)} ${unit}.`);
      return;
    }
    if (!date || !time) return setError("Choose a date and time.");
    if (date > today) return setError("That date is in the future.");
    setSaving(true);
    setError(null);
    const payload = {
      site: site as MeasurementSiteKey,
      side: sided ? side : null,
      value: n,
      unit,
      measuredAt: toInstantIso(date, time, tz),
      source: entry?.source ?? "manual",
      notes: notes.trim() || null,
    };
    const saved = await run(() =>
      entry
        ? updateMeasurementAction({ ...payload, id: entry.id, baseVersion: entry.version })
        : // `true`: a queued add counts as saved (run() resolves to the data, null means failure).
          mutate({ name: "measurement.add", payload: { ...payload, id: newId }, fallback: true as const }, () => addMeasurementAction({ ...payload, id: newId })),
    );
    setSaving(false);
    if (saved) {
      onOpenChange(false);
      onDone();
    }
  };

  const remove = async () => {
    if (!entry) return;
    setSaving(true);
    const done = await run(() => deleteMeasurementAction({ id: entry.id, baseVersion: entry.version }));
    setSaving(false);
    setConfirming(false);
    if (done) {
      onOpenChange(false);
      onDone();
    }
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        side={desktop ? "right" : "bottom"}
        width={440}
        title={entry ? "Edit measurement" : "Add measurement"}
        description="Measure at the same spot and time of day for comparable numbers."
        footer={
          <div className="flex w-full items-center gap-2">
            {entry && (
              <Button variant="destructive" className={BTN} icon={<Trash2 aria-hidden className="size-4" />} onClick={() => setConfirming(true)} disabled={saving}>
                Delete
              </Button>
            )}
            <Button className={`${BTN} ml-auto`} onClick={save} loading={saving}>
              {entry ? "Save changes" : "Save measurement"}
            </Button>
          </div>
        }
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Select label="Site" options={SITE_OPTIONS} value={site} onValueChange={setSite} />
          {sided && (
            <SegmentedControl
              label="Side"
              size="lg"
              block
              value={side}
              onValueChange={(v) => setSide(v as "left" | "right")}
              options={[
                { value: "left", label: "Left" },
                { value: "right", label: "Right" },
              ]}
            />
          )}
          <div className="flex items-end gap-3">
            <Input
              label="Value"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={value}
              onValueChange={(v) => {
                setValue(v);
                setError(null);
              }}
              error={error ?? undefined}
              className="flex-1"
            />
            <SegmentedControl
              label="Unit"
              size="lg"
              value={unit}
              onValueChange={changeUnit}
              options={[
                { value: "cm", label: "cm" },
                { value: "in", label: "in" },
              ]}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label="Date" value={date} onValueChange={setDate} max={today} />
            <TimePicker label="Time" value={time} onValueChange={setTime} hour12={false} />
          </div>
          <Textarea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={2} />
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>
            Save
          </button>
        </form>
      </Sheet>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        size="sm"
        title="Delete this measurement?"
        description="It will be removed from your history and charts."
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="secondary" className={BTN} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button variant="destructive" className={BTN} onClick={remove} loading={saving}>
              Delete
            </Button>
          </div>
        }
      />
    </>
  );
}
