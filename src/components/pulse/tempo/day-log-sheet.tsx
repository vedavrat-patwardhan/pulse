"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { CalendarCheck, Mic } from "lucide-react";
import Link from "next/link";
import { draftDayLogAction, saveDayLogAction } from "@/app/(app)/tempo/day-log-actions";
import { Button } from "@/components/button";
import { Sheet } from "@/components/sheet";
import { formatMinute } from "@/lib/time";
import { DAY_LOG_MAX_CHARS, DAY_LOG_MEALS, type ReviewedDayLog, type ReviewedEntry } from "@/modules/assistant/domain/day-log";
import { useVoiceTyping } from "./use-voice-typing";

const KIND_LABEL: Record<ReviewedEntry["kind"], string> = {
  wake: "Wake-up", water: "Water", breathwork: "Breathing", yoga: "Yoga", gym: "Gym workout",
  run: "Run", mobility: "Mobility", walk: "Walk", meal: "Meal", custom: "Activity",
};
const FIELD = "min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40";
const LABEL = "flex min-w-0 flex-col gap-1 text-xs text-muted-foreground";
const SAVE_BATCH_SIZE = 5;
const toNumber = (value: string) => value === "" ? null : Number(value);
function fromClock(value: string) {
  if (!value) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

type EntryState = { chosen: boolean; saved?: boolean; error?: string };
type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialText: string;
  autoReview: boolean;
};

function EntryEditor({ row, update }: { row: ReviewedEntry; update: (patch: Partial<ReviewedEntry>) => void }) {
  return (
    <div className="mt-3 space-y-3">
      <label className={LABEL}>Title<input className={FIELD} value={row.title} maxLength={100} onChange={(e) => update({ title: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>Start time
          <input type="time" className={FIELD} value={row.minute === null ? "" : formatMinute(row.minute)} onChange={(e) => update({ minute: fromClock(e.target.value) })} />
        </label>
        {row.kind === "water" ? (
          <label className={LABEL}>Amount (mL)
            <input type="number" className={FIELD} min={1} max={3000} value={row.amountMl ?? ""} onChange={(e) => update({ amountMl: toNumber(e.target.value) })} />
          </label>
        ) : row.kind === "meal" ? (
          <label className={LABEL}>Meal type
            <select className={FIELD} value={row.mealType ?? ""} onChange={(e) => update({ mealType: (e.target.value || null) as ReviewedEntry["mealType"] })}>
              <option value="">Choose meal</option>
              {DAY_LOG_MEALS.map((meal) => <option key={meal} value={meal}>{meal}</option>)}
            </select>
          </label>
        ) : row.kind !== "wake" ? (
          <label className={LABEL}>Duration (min)
            <input type="number" className={FIELD} min={1} max={600} value={row.durationMin ?? ""} onChange={(e) => update({ durationMin: toNumber(e.target.value) })} />
          </label>
        ) : null}
      </div>
      {row.food.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">Estimated nutrition for each logged portion</p>
          {row.food.map((item, index) => {
            const edit = (patch: Partial<typeof item>) => update({ food: row.food.map((food, i) => i === index ? { ...food, ...patch } : food) });
            return (
              <fieldset key={index} className="space-y-2 rounded-lg border border-border p-2.5">
                <label className={LABEL}>Food and portion<input className={FIELD} value={item.name} maxLength={120} onChange={(e) => edit({ name: e.target.value })} /></label>
                <div className="grid grid-cols-2 gap-2">
                  {([["kcal", "Calories"], ["proteinG", "Protein (g)"], ["carbsG", "Carbs (g)"], ["fatG", "Fat (g)"]] as const).map(([key, label]) => (
                    <label key={key} className={LABEL}>{label}<input type="number" min={0} step="any" className={FIELD} value={item[key]} onChange={(e) => edit({ [key]: Number(e.target.value) })} /></label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}
      {row.exercises.length > 0 && (
        <div className="space-y-2">
          {row.exercises.map((exercise, index) => {
            const edit = (patch: Partial<typeof exercise>) => update({ exercises: row.exercises.map((item, i) => i === index ? { ...item, ...patch } : item) });
            return (
              <fieldset key={index} className="space-y-2 rounded-lg border border-border p-2.5">
                <label className={LABEL}>Exercise<input className={FIELD} value={exercise.name} maxLength={100} onChange={(e) => edit({ name: e.target.value })} /></label>
                <div className="grid grid-cols-2 gap-2">
                  {([["sets", "Sets"], ["reps", "Reps"], ["durationSec", "Seconds"], ["weightKg", "Weight (kg)"]] as const).map(([key, label]) => (
                    <label key={key} className={LABEL}>{label}<input className={FIELD} type="number" min={key === "weightKg" ? 0 : 1} step={key === "weightKg" ? "any" : 1} value={exercise[key] ?? ""} onChange={(e) => edit({ [key]: key === "sets" ? Number(e.target.value) : toNumber(e.target.value) })} /></label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}
      {row.kind !== "water" && <label className={LABEL}>Notes<textarea className={FIELD} rows={3} maxLength={2000} value={row.notes} onChange={(e) => update({ notes: e.target.value })} /></label>}
    </div>
  );
}

export function DayLogSheet({ open, onOpenChange, initialText, autoReview }: Props) {
  const [text, setText] = useState(initialText);
  const [draft, setDraft] = useState<ReviewedDayLog | null>(null);
  const [state, setState] = useState<Record<string, EntryState>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveInterrupted, setSaveInterrupted] = useState(false);
  const [busy, start] = useTransition();
  const sentAutomatically = useRef(false);
  const voice = useVoiceTyping(open && !draft && !busy, (part) => setText((value) => `${value} ${part}`.trimStart().slice(0, DAY_LOG_MAX_CHARS)));

  const review = () => {
    voice.cancel();
    start(async () => {
      setError(null);
      try {
        const result = await draftDayLogAction(text);
        if (!result.ok) return setError(result.error);
        if (!result.data.entries.length) return setError("Tempo didn’t find any completed events. Add a few details and try again.");
        setState(Object.fromEntries(result.data.entries.map((row) => [row.id, { chosen: true }])));
        setDraft(result.data);
      } catch {
        setError("Couldn’t reach Tempo. Your text is still here.");
      }
    });
  };

  const startAutomaticReview = useEffectEvent(review);
  useEffect(() => {
    if (open && autoReview && !sentAutomatically.current) {
      sentAutomatically.current = true;
      startAutomaticReview();
    }
  }, [open, autoReview]);

  const chosen = draft?.entries.filter((row) => state[row.id]?.chosen && !state[row.id]?.saved) ?? [];
  const saved = draft?.entries.filter((row) => state[row.id]?.saved).length ?? 0;
  const submit = () => {
    if (!draft || !chosen.length) return;
    start(async () => {
      setError(null);
      try {
        for (let index = 0; index < chosen.length; index += SAVE_BATCH_SIZE) {
          const entries = chosen.slice(index, index + SAVE_BATCH_SIZE);
          const result = await saveDayLogAction({ date: draft.date, entries });
          if (!result.ok) return setError(result.error);
          setState((old) => {
            const next = { ...old };
            for (const row of result.data) {
              next[row.id] = row.ok
                ? { chosen: false, saved: true }
                : { chosen: true, error: row.error };
            }
            return next;
          });
        }
        setSaveInterrupted(false);
      } catch {
        setSaveInterrupted(true);
        setError("The save didn’t finish. Retry the same review to check which entries were saved.");
      }
    });
  };

  return (
    <Sheet open={open} onOpenChange={(value) => { if (!busy) onOpenChange(value); }} title="Log my day"
      description="Tell Tempo what you did, then review the entries before saving.">
      <div className="space-y-4 pb-4">
        {!draft ? (
          <>
            <label className={LABEL}>Tell Tempo about your day
              <textarea className={FIELD} rows={7} placeholder="I woke up at 5:30, drank 400 mL of water…" value={text}
                disabled={busy} maxLength={DAY_LOG_MAX_CHARS} onChange={(event) => setText(event.target.value)} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={busy || text.trim().length < 4} onClick={review} loading={busy}>Review entries</Button>
              <Button variant="outline" disabled={busy || voice.state === "finishing"} onClick={voice.toggle}
                icon={<Mic aria-hidden />} aria-pressed={voice.state !== "ready"}>
                {voice.state === "listening" ? "Stop dictation" : voice.state === "finishing" ? "Transcribing…" : "Dictate"}
              </Button>
            </div>
            {voice.notice && <p role="status" className="text-sm text-muted-foreground">{voice.notice}</p>}
          </>
        ) : (
          <>
            <label className={LABEL}>Log date<input className={FIELD} type="date" value={draft.date} disabled={busy || saved > 0 || saveInterrupted}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
            <ul aria-label="Review entries" className="space-y-2">
              {draft.entries.map((row) => {
                const status = state[row.id];
                return (
                  <li key={row.id} className="min-w-0 rounded-xl border border-border px-3 py-2.5">
                    <label className="flex cursor-pointer items-start gap-3">
                      <input className="mt-1 size-4 shrink-0 accent-primary" type="checkbox" checked={status?.saved || status?.chosen || false}
                        disabled={busy || status?.saved} onChange={(e) => setState({ ...state, [row.id]: { ...status, chosen: e.target.checked } })} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium [overflow-wrap:anywhere]">{row.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {KIND_LABEL[row.kind]} · {row.minute === null ? "Time needed" : formatMinute(row.minute)}
                          {row.amountMl ? ` · ${row.amountMl} mL` : row.durationMin ? ` · ${row.durationMin} min` : ""}
                          {row.food.length > 0 ? ` · ${row.food.length} estimated food portions` : ""}
                          {status?.saved ? " · Saved" : ""}
                        </span>
                      </span>
                    </label>
                    {row.notes && <p className="mt-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.notes}</p>}
                    {status?.error && <p role="alert" className="mt-2 text-xs text-destructive">{status.error}</p>}
                    {!status?.saved && <details className="mt-2 text-sm">
                      <summary className="cursor-pointer text-primary">Edit entry</summary>
                      <fieldset disabled={busy} className="min-w-0">
                        <EntryEditor row={row} update={(patch) => setDraft({ ...draft, entries: draft.entries.map((item) => item.id === row.id ? { ...item, ...patch } : item) })} />
                      </fieldset>
                    </details>}
                  </li>
                );
              })}
            </ul>
            {saved > 0 && <p role="status" className="flex items-center gap-2 text-sm"><CalendarCheck aria-hidden className="size-4 text-primary" />{saved} {saved === 1 ? "entry" : "entries"} saved</p>}
            <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border bg-background py-3">
              {chosen.length > 0 && <Button onClick={submit} disabled={busy || !draft.date} loading={busy}>Save {chosen.length} {chosen.length === 1 ? "entry" : "entries"}</Button>}
              {saved === 0 && !saveInterrupted && <Button variant="outline" disabled={busy} onClick={() => { setDraft(null); setError(null); }}>Edit report</Button>}
              {saved > 0 && <Link href={`/today?date=${draft.date}`} onClick={() => onOpenChange(false)}
                className="inline-flex min-h-9 items-center rounded-full px-3 text-sm font-medium text-primary hover:bg-accent">View timeline</Link>}
            </div>
          </>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </Sheet>
  );
}
