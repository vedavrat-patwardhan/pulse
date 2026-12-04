"use client";

import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { recordTimelineCompletionAction } from "@/app/(app)/today/actions";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { TimePicker } from "@/components/time-picker";
import { formatMinute, plannedToInstant } from "@/lib/time";
import type { ActivityOps } from "../activity/use-activity-ops";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "../category-meta";
import { timeToMinute, type ActivityView } from "./activity-model";
import { useMediaQuery } from "./use-clock";

const OPTIONS = CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));
const MODES = [
  { value: "completed", label: "Record a completed activity" },
  { value: "water", label: "Log water" },
  { value: "planned", label: "Plan an activity" },
] as const;
type Mode = (typeof MODES)[number]["value"];

function Form({
  date,
  today,
  tz,
  nowMinute,
  activities,
  logWater,
  plannedOnly,
  ops,
  close,
}: {
  date: string;
  today: string;
  tz: string;
  nowMinute: number;
  activities: ActivityView[];
  logWater: (amountMl: number, at: string) => Promise<void>;
  plannedOnly: boolean;
  ops: ActivityOps;
  close: () => void;
}) {
  const [mode, setMode] = useState<Mode>(plannedOnly ? "planned" : "completed");
  const [activityId, setActivityId] = useState("new");
  const [entryId] = useState(() => uuidv7());
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("custom");
  const [initialStart] = useState(() => date !== today ? 540 : plannedOnly
    ? Math.min(1380, Math.max(0, Math.ceil(nowMinute / 5) * 5))
    : Math.min(1439, Math.max(0, Math.floor(nowMinute))));
  const [start, setStart] = useState<string | null>(formatMinute(initialStart));
  const [end, setEnd] = useState<string | null>(plannedOnly ? formatMinute(initialStart + 30) : null);
  const [water, setWater] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const upcoming = activities.filter((a) => a.status === "upcoming");
  const existing = mode === "completed" ? upcoming.find((a) => a.id === activityId) : undefined;

  const chooseMode = (value: string) => {
    const next = value as Mode;
    setMode(next);
    setError(null);
    setEnd(next === "planned" ? formatMinute(Math.min((timeToMinute(start) ?? 540) + 30, 1439)) : null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const startMinute = timeToMinute(start);
    const endMinute = timeToMinute(end);
    const amount = Number(water);
    if (mode !== "water" && !existing && !title.trim()) return setError("Give the activity a title.");
    if (startMinute === null) return setError("Choose a start time.");
    if (mode === "planned" && endMinute === null) return setError("Choose an end time.");
    if (mode !== "water" && endMinute !== null && endMinute <= startMinute) return setError("End must be after start.");
    if (mode === "water" && (!Number.isInteger(amount) || amount < 1 || amount > 3000)) return setError("Enter 1–3000 mL.");
    const at = plannedToInstant(date, startMinute, tz);
    if (mode !== "planned" && at > new Date()) return setError("Choose a time that has already passed.");
    setError(null);
    setBusy(true);
    try {
      if (mode === "planned") {
        if (await ops.add({ localDate: date, title, category, startMinute, endMinute: endMinute! })) close();
        return;
      }
      if (mode === "water") {
        await logWater(amount, at.toISOString());
      } else {
        const durationMin = endMinute === null ? undefined : endMinute - startMinute;
        const timing = { startMinute, durationMin };
        const result = await recordTimelineCompletionAction(date, existing
          ? { action: "complete", id: existing.id, baseVersion: existing.version, ...timing }
          : { action: "log", title, category, ...timing }, entryId);
        if (!result.ok) return setError(result.error);
      }
      close();
    } catch {
      setError("Couldn’t save the entry. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 pt-1">
      {!plannedOnly && <Select label="Update" options={[...MODES]} value={mode} onValueChange={chooseMode} />}
      {mode === "completed" && upcoming.length > 0 && (
        <Select label="Activity" value={activityId} options={[
          { value: "new", label: "New activity" },
          ...upcoming.map((row) => ({ value: row.id, label: `${formatMinute(row.plannedStartMinute)} · ${row.title}` })),
        ]} onValueChange={setActivityId} />
      )}
      {mode === "water" ? (
        <Input label="Amount (mL)" type="number" inputMode="numeric" min={1} max={3000} value={water} onValueChange={setWater} />
      ) : !existing && <>
        <Input label="Title" value={title} onValueChange={setTitle} maxLength={120} placeholder="For example, Stretch" />
        <Select label="Category" options={OPTIONS} value={category} onValueChange={(v) => setCategory(v as Category)} />
      </>}
      <div className="grid grid-cols-2 gap-3">
        <TimePicker label={mode === "water" ? "Time" : "Start"} value={start} onValueChange={setStart} minuteStep={1} />
        {mode !== "water" && <TimePicker label={mode === "planned" ? "End" : "End (optional)"} value={end} onValueChange={setEnd} minuteStep={1} />}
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
          {plannedOnly ? "Add activity" : "Save to timeline"}
        </Button>
      </div>
    </form>
  );
}

export function AddActivitySheet({ open, onOpenChange, ...form }: Omit<Parameters<typeof Form>[0], "close"> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      side={desktop ? "right" : "bottom"}
      title={form.plannedOnly ? "Add activity" : "Update timeline"}
      description={form.plannedOnly ? "Adds one activity to this day only." : "Record what happened or change the plan for this day."}
    >
      {({ close }) => <Form key={String(form.plannedOnly)} {...form} close={close} />}
    </Sheet>
  );
}
