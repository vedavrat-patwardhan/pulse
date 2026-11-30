"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { mutate } from "@/offline/mutate";
import { addMetricAction, deleteMetricAction, updateMetricAction } from "@/app/(app)/me/body/actions";
import { Button } from "@/components/button";
import { DatePicker } from "@/components/date-picker";
import { Dialog } from "@/components/dialog";
import { Input } from "@/components/input";
import { SegmentedControl } from "@/components/segmented-control";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { Textarea } from "@/components/textarea";
import { TimePicker } from "@/components/time-picker";
import { isUnitValidFor, METRIC_LABEL, METRIC_RANGE, METRIC_UNIT, toCanonical, type MetricType } from "@/modules/metrics/domain/metrics";
import { kgToLb, lbToKg, round } from "@/modules/metrics/domain/units";
import { useMediaQuery } from "../today/use-clock";
import {
  ENTRY_TYPES,
  fmtNumber,
  MASS_ENTRY_TYPES,
  metricDp,
  metricUnitLabel,
  parseNumber,
  sourceOptionsFor,
  toInstantIso,
  toLocalParts,
} from "./body-model";
import { useBodyRunner } from "./use-body-data";

/** An existing entry being edited (value in its canonical unit). */
export type EditableMetric = {
  id: string;
  version: number;
  type: MetricType;
  value: number;
  measuredAt: string;
  source: string;
  notes: string | null;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tz: string;
  /** The user's local "YYYY-MM-DD" today; entries can't be dated after it. */
  today: string;
  /** null = a new entry. */
  entry: EditableMetric | null;
  defaultType: MetricType;
  /** Called after a successful save or delete so the caller can refetch. */
  onDone: () => void;
};

const BTN = "min-h-11";
const TYPE_OPTIONS = ENTRY_TYPES.map((t) => ({ value: t, label: METRIC_LABEL[t] }));

/**
 * Add / edit / delete one health-metric entry. Mount it with a fresh `key` each time it opens so the form
 * starts from the entry (or from "now" for a new one); an add keeps one client id so a retry can't duplicate.
 */
export function MetricSheet({ open, onOpenChange, tz, today, entry, defaultType, onDone }: Props) {
  const desktop = useMediaQuery("(min-width: 768px)");
  const run = useBodyRunner();
  const [newId] = useState(() => uuidv7());
  const initial = entry ? toLocalParts(entry.measuredAt, tz) : toLocalParts(new Date().toISOString(), tz);

  const [type, setType] = useState<MetricType>(entry?.type ?? defaultType);
  const [unit, setUnit] = useState<string>(entry ? METRIC_UNIT[entry.type] : METRIC_UNIT[defaultType]);
  const [value, setValue] = useState(entry ? fmtNumber(entry.value, metricDp(entry.type)) : "");
  const [date, setDate] = useState<string | null>(initial.date);
  const [time, setTime] = useState<string | null>(initial.time);
  const [source, setSource] = useState(entry?.source ?? "manual");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const isMass = MASS_ENTRY_TYPES.has(type);

  const changeType = (next: string) => {
    const t = next as MetricType;
    setType(t);
    setUnit(METRIC_UNIT[t]);
    setError(null);
  };

  const changeUnit = (next: string) => {
    const n = parseNumber(value);
    if (n !== null && next !== unit) setValue(String(round(next === "lb" ? kgToLb(n) : lbToKg(n), 1)));
    setUnit(next);
    setError(null);
  };

  const validate = (): number | null => {
    const n = parseNumber(value);
    if (n === null || n <= 0) return fail("Enter a value above zero.");
    if (!isUnitValidFor(type, unit)) return fail("That unit doesn't fit this measurement.");
    const [min, max] = METRIC_RANGE[type];
    const canonical = toCanonical(type, n, unit).value;
    if (canonical < min || canonical > max) return fail(`That value looks out of range (${min} to ${max} ${metricUnitLabel(type, METRIC_UNIT[type])}).`);
    if (!date || !time) return fail("Choose a date and time.");
    if (date > today) return fail("That date is in the future.");
    return n;
  };
  const fail = (message: string): null => {
    setError(message);
    return null;
  };

  const save = async () => {
    const n = validate();
    if (n === null || !date || !time) return;
    setSaving(true);
    setError(null);
    const payload = { type, value: n, unit, measuredAt: toInstantIso(date, time, tz), source, notes: notes.trim() || null };
    const saved = await run(() =>
      entry
        ? updateMetricAction({ ...payload, id: entry.id, baseVersion: entry.version })
        : // `true`: a queued add counts as saved (run() resolves to the data, null means failure).
          mutate({ name: "metric.add", payload: { ...payload, id: newId }, fallback: true as const }, () => addMetricAction({ ...payload, id: newId })),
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
    const done = await run(() => deleteMetricAction({ id: entry.id, baseVersion: entry.version }));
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
        title={entry ? "Edit entry" : "Add entry"}
        description="Values are stored in metric units (kg, %, bpm)."
        footer={
          <div className="flex w-full items-center gap-2">
            {entry && (
              <Button variant="destructive" className={BTN} icon={<Trash2 aria-hidden className="size-4" />} onClick={() => setConfirming(true)} disabled={saving}>
                Delete
              </Button>
            )}
            <Button className={`${BTN} ml-auto`} onClick={save} loading={saving}>
              {entry ? "Save changes" : "Save entry"}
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
          <Select label="Measurement" options={TYPE_OPTIONS} value={type} onValueChange={changeType} />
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
              trailing={isMass ? undefined : <span className="text-xs text-muted-foreground">{metricUnitLabel(type, METRIC_UNIT[type])}</span>}
              className="flex-1"
            />
            {isMass && (
              <SegmentedControl
                label="Unit"
                size="lg"
                value={unit}
                onValueChange={changeUnit}
                options={[
                  { value: "kg", label: "kg" },
                  { value: "lb", label: "lb" },
                ]}
              />
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DatePicker label="Date" value={date} onValueChange={setDate} max={today} />
            <TimePicker label="Time" value={time} onValueChange={setTime} hour12={false} />
          </div>
          <Select label="Source" options={sourceOptionsFor(source)} value={source} onValueChange={setSource} />
          <Textarea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={2} />
          {/* Enter submits from the single-line fields. */}
          <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>
            Save
          </button>
        </form>
      </Sheet>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        size="sm"
        title="Delete this entry?"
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
