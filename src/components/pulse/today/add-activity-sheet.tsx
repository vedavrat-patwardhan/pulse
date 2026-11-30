"use client";

import { useState } from "react";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { TimePicker } from "@/components/time-picker";
import { formatMinute } from "@/lib/time";
import type { ActivityOps } from "../activity/use-activity-ops";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "../category-meta";
import { timeToMinute } from "./activity-model";
import { useMediaQuery } from "./use-clock";

const OPTIONS = CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));

function Form({
  date,
  nowMinute,
  ops,
  close,
}: {
  date: string;
  nowMinute: number;
  ops: ActivityOps;
  close: () => void;
}) {
  // Next 5-minute mark, kept inside the day.
  const [defaults] = useState(() => {
    const start = Math.min(1380, Math.max(0, Math.ceil(nowMinute / 5) * 5));
    return { start: formatMinute(start), end: formatMinute(start + 30) };
  });
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("custom");
  const [start, setStart] = useState<string | null>(defaults.start);
  const [end, setEnd] = useState<string | null>(defaults.end);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const startMinute = timeToMinute(start);
    const endMinute = timeToMinute(end);
    if (!title.trim()) return setError("Give the activity a title.");
    if (startMinute === null || endMinute === null) return setError("Choose a start and an end time.");
    if (endMinute <= startMinute) return setError("End must be after start.");
    setError(null);
    setBusy(true);
    const ok = await ops.add({ localDate: date, title, category, startMinute, endMinute });
    setBusy(false);
    if (ok) close();
  };

  return (
    <form onSubmit={submit} className="space-y-4 pt-1">
      <Input label="Title" value={title} onValueChange={setTitle} maxLength={120} autoFocus placeholder="For example, Stretch" />
      <Select label="Category" options={OPTIONS} value={category} onValueChange={(v) => setCategory(v as Category)} />
      <div className="grid grid-cols-2 gap-3">
        <TimePicker label="Start" value={start} onValueChange={setStart} minuteStep={5} />
        <TimePicker label="End" value={end} onValueChange={setEnd} minuteStep={5} />
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="min-h-11" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" className="min-h-11" loading={busy}>
          Add activity
        </Button>
      </div>
    </form>
  );
}

export function AddActivitySheet({
  open,
  onOpenChange,
  date,
  nowMinute,
  ops,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  nowMinute: number;
  ops: ActivityOps;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side={desktop ? "right" : "bottom"}
      title="Add activity"
      description="Adds one activity to this day only."
    >
      {({ close }) => <Form date={date} nowMinute={nowMinute} ops={ops} close={close} />}
    </Sheet>
  );
}
