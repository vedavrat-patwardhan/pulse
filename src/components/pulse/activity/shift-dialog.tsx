"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { applyShiftAction, previewShiftAction, skipActivityAction, undoShiftAction } from "@/app/(app)/today/actions";
import { Button } from "@/components/button";
import { Checkbox } from "@/components/checkbox";
import { Dialog } from "@/components/dialog";
import { SegmentedControl } from "@/components/segmented-control";
import { StepperInput } from "@/components/stepper-input";
import { toast } from "@/components/toast-stack";
import { formatMinute } from "@/lib/time";
import type { ActivityView } from "../today/activity-model";

type PreviewResult = Awaited<ReturnType<typeof previewShiftAction>>;
type Preview = Extract<PreviewResult, { ok: true }>["data"];
type Loaded = { key: string; data?: Preview; error?: string };

const PRESETS = [-15, 10, 15, 30];
const MINUS = "−";
const OPTIONS = [
  { value: "-15", label: `${MINUS}15` },
  { value: "10", label: "+10" },
  { value: "15", label: "+15" },
  { value: "30", label: "+30" },
  { value: "custom", label: "Custom" },
];

function initialChoice(drift: number): { choice: string; custom: number } {
  if (PRESETS.includes(drift)) return { choice: String(drift), custom: drift };
  if (drift > 0) return { choice: "custom", custom: Math.min(240, drift) };
  return { choice: "15", custom: 20 };
}

/**
 * "Adjust day": previews the shift of everything still ahead, then applies it as one batch.
 * Mount it with a fresh `key` each time it opens so it starts from the current drift.
 */
export function ShiftDialog({
  open,
  onOpenChange,
  date,
  drift,
  activities,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  drift: number;
  activities: ActivityView[];
}) {
  const router = useRouter();
  const [init] = useState(() => initialChoice(drift));
  const [choice, setChoice] = useState(init.choice);
  const [custom, setCustom] = useState(init.custom);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [skipIds, setSkipIds] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);

  const delta = choice === "custom" ? custom : Number(choice);
  const key = `${date}:${delta}`;

  useEffect(() => {
    if (!open || delta === 0) return;
    let live = true;
    previewShiftAction({ localDate: date, deltaMin: delta })
      .then((res) => {
        if (live) setLoaded(res.ok ? { key, data: res.data } : { key, error: res.error });
      })
      .catch(() => {
        if (live) setLoaded({ key, error: "Couldn't load the preview. Try again." });
      });
    return () => {
      live = false;
    };
  }, [open, delta, date, key]);

  const current = loaded?.key === key ? loaded : null;
  const preview = current?.data;
  const loading = delta !== 0 && !current;
  // Optional unfit items start checked; a user's own choice replaces the default.
  const skipping = skipIds ?? new Set((preview?.unfit ?? []).filter((u) => u.suggestSkip).map((u) => u.id));
  const toggleSkip = (id: string, on: boolean) => {
    const next = new Set(skipping);
    if (on) next.add(id);
    else next.delete(id);
    setSkipIds(next);
  };

  const moves = preview?.moves ?? [];
  const skipList = (preview?.unfit ?? []).filter((u) => skipping.has(u.id));
  const canApply = !busy && !loading && !current?.error && moves.length + skipList.length > 0;

  const apply = async (close: () => void) => {
    if (!preview) return;
    setBusy(true);
    try {
      let batchId: string | null = null;
      if (moves.length > 0) {
        const res = await applyShiftAction({
          localDate: date,
          reason: "manual",
          moves: moves.map((m) => ({ id: m.id, baseVersion: m.baseVersion, toStart: m.toStart, toEnd: m.toEnd })),
        });
        if (!res.ok) {
          if (res.code === "conflict") {
            toast("Changed elsewhere — refreshed");
            router.refresh();
            close();
          } else toast(res.error, { type: "error" });
          return;
        }
        batchId = res.data.batchId;
      }
      let skipped = 0;
      for (const u of skipList) {
        const a = activities.find((x) => x.id === u.id);
        if (!a) continue;
        const res = await skipActivityAction({ id: a.id, baseVersion: a.version });
        if (res.ok) skipped += 1;
        else toast(`Couldn't skip ${u.title}`, { type: "error" });
      }
      close();
      const parts = [
        moves.length > 0 ? `${moves.length} moved` : null,
        skipped > 0 ? `${skipped} skipped` : null,
      ].filter(Boolean);
      toast("Day adjusted", {
        description: parts.join(", "),
        duration: 10_000,
        action: batchId
          ? {
              label: "Undo",
              onClick: async () => {
                const undone = await undoShiftAction({ batchId });
                if (undone.ok) toast("Shift undone");
                else toast(undone.code === "conflict" ? "Can't undo: something changed since." : undone.error, { type: "error" });
              },
            }
          : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="md"
      title="Adjust the rest of the day"
      description="Moves what is still ahead by the same amount. Fixed items stay where they are."
      footer={({ close }) => (
        <>
          <Button variant="ghost" className="min-h-11" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" className="min-h-11" disabled={!canApply} loading={busy} onClick={() => void apply(close)}>
            Apply
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="text-[13px] font-medium">Shift by (minutes)</p>
          <SegmentedControl label="Shift by minutes" options={OPTIONS} value={choice} onValueChange={setChoice} size="lg" block />
          {choice === "custom" && (
            <StepperInput label="Custom shift in minutes" value={custom} onValueChange={setCustom} min={-240} max={240} step={5} unit="min" variant="field" />
          )}
        </div>

        <div aria-live="polite">
          {delta === 0 ? (
            <p className="text-[13px] text-muted-foreground">Choose how far to shift.</p>
          ) : loading ? (
            <p className="text-[13px] text-muted-foreground">Working out the new times…</p>
          ) : current?.error ? (
            <p role="alert" className="text-[13px] text-destructive">
              {current.error}
            </p>
          ) : preview ? (
            <PreviewList preview={preview} skipping={skipping} onToggle={toggleSkip} />
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}

function PreviewList({
  preview,
  skipping,
  onToggle,
}: {
  preview: Preview;
  skipping: Set<string>;
  onToggle: (id: string, on: boolean) => void;
}) {
  if (preview.moves.length === 0 && preview.unfit.length === 0 && preview.locked.length === 0) {
    return <p className="text-[13px] text-muted-foreground">Nothing needs to move.</p>;
  }
  return (
    <ul className="divide-y divide-border border-y border-border text-[14px]">
      {preview.moves.map((m) => (
        <li key={m.id} className="flex items-baseline justify-between gap-3 py-2.5">
          <span className="min-w-0 truncate">{m.title}</span>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {formatMinute(m.fromStart)} → <span className="text-foreground">{formatMinute(m.toStart)}</span>
          </span>
        </li>
      ))}
      {preview.unfit.map((u) => (
        <li key={u.id} className="py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{u.title}</span>
            <span className="shrink-0 text-[13px] text-muted-foreground">Doesn&apos;t fit — skip?</span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">{u.reason}</p>
          <Checkbox className="mt-1" size="md" label={`Skip ${u.title}`} checked={skipping.has(u.id)} onCheckedChange={(on) => onToggle(u.id, on)} />
        </li>
      ))}
      {preview.locked.map((l) => (
        <li key={l.id} className="flex items-center justify-between gap-3 py-2.5 text-muted-foreground">
          <span className="flex min-w-0 items-center gap-1.5">
            <Lock aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{l.title}</span>
          </span>
          <span className="shrink-0 text-[13px] tabular-nums">
            {formatMinute(l.startMinute)} · fixed
          </span>
        </li>
      ))}
    </ul>
  );
}
