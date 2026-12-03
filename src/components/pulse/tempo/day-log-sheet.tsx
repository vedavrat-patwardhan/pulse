"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { CalendarCheck, Mic } from "lucide-react";
import Link from "next/link";
import { setProgrammePausedAction } from "@/app/(app)/train/actions";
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

type Draft = ReviewedDayLog & { questions: string[]; conversationId: string; programme: { id: string; name: string } | null; programmeNotice: string | null };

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
      {(row.kind === "walk" || row.kind === "run") && (
        <label className={LABEL}>Distance (m)
          <input type="number" className={FIELD} min={1} value={row.distanceM ?? ""} onChange={(e) => update({ distanceM: toNumber(e.target.value) })} />
        </label>
      )}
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
                  {([["sets", "Sets"], ["reps", "Reps"], ["durationSec", "Seconds"], ["weightKg", "Weight (kg)"], ["restSec", "Rest (s)"]] as const).map(([key, label]) => (
                    <label key={key} className={LABEL}>{label}<input className={FIELD} type="number" min={key === "weightKg" || key === "restSec" ? 0 : 1} step={key === "weightKg" ? "any" : 1} value={exercise[key] ?? ""} onChange={(e) => edit({ [key]: key === "sets" ? Number(e.target.value) : toNumber(e.target.value) })} /></label>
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
  const [draft, setDraft] = useState<Draft | null>(null);
  const [answer, setAnswer] = useState("");
  const [answered, setAnswered] = useState<string[]>([]);
  const [programmeChosen, setProgrammeChosen] = useState(true);
  const [programmeSaved, setProgrammeSaved] = useState(false);
  const [state, setState] = useState<Record<string, EntryState>>({});
  const [error, setError] = useState<string | null>(null);
  const [saveInterrupted, setSaveInterrupted] = useState(false);
  const [busy, start] = useTransition();
  const sentAutomatically = useRef(false);
  const voice = useVoiceTyping(open && !busy, (part) => {
    const append = (value: string) => `${value} ${part}`.trimStart();
    if (draft) setAnswer((value) => append(value).slice(0, 2500));
    else setText((value) => append(value).slice(0, DAY_LOG_MAX_CHARS));
  });

  const review = (clarification?: string) => {
    voice.cancel();
    start(async () => {
      setError(null);
      try {
        const result = await draftDayLogAction(clarification ? {
          report: [text, ...answered.map((item) => "Earlier clarification: " + item)].join("\n").slice(0, DAY_LOG_MAX_CHARS),
          clarification, conversationId: draft?.conversationId,
        } : text);
        if (!result.ok) return setError(result.error);
        if (!result.data.entries.length && !result.data.programme && !result.data.programmeNotice && !result.data.questions.length) return setError("Tempo didn’t find any completed events. Add a few details and try again.");
        setState(Object.fromEntries(result.data.entries.map((row) => [row.id, { chosen: true }])));
        setDraft(result.data);
        if (clarification) {
          setAnswered((previous) => [...previous, clarification]);
          setAnswer("");
        }
      } catch {
        setError("Couldn’t reach Tempo. Your text is still here.");
      }
    });
  };

  const startAutomaticReview = useEffectEvent(() => review());
  useEffect(() => {
    if (open && autoReview && !sentAutomatically.current) {
      sentAutomatically.current = true;
      startAutomaticReview();
    }
  }, [open, autoReview]);

  const chosen = draft?.entries.filter((row) => state[row.id]?.chosen && !state[row.id]?.saved) ?? [];
  const saved = draft?.entries.filter((row) => state[row.id]?.saved).length ?? 0;
  const pause = draft?.programme && programmeChosen && !programmeSaved ? draft.programme : null;
  const startedSaving = saved > 0 || programmeSaved || saveInterrupted;
  const submit = () => {
    if (!draft || (!chosen.length && !pause)) return;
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
        if (pause) {
          const result = await setProgrammePausedAction({ id: pause.id, paused: true });
          if (!result.ok) return setError(result.error);
          setProgrammeSaved(true);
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
              <Button disabled={busy || text.trim().length < 4} onClick={() => review()} loading={busy}>Review entries</Button>
              <Button variant="outline" disabled={busy || voice.state === "finishing"} onClick={voice.toggle}
                icon={<Mic aria-hidden />} aria-pressed={voice.state !== "ready"}>
                {voice.state === "listening" ? "Stop dictation" : voice.state === "finishing" ? "Transcribing…" : "Dictate"}
              </Button>
            </div>
            {voice.notice && <p role="status" className="text-sm text-muted-foreground">{voice.notice}</p>}
          </>
        ) : (
          <>
            <label className={LABEL}>Log date<input className={FIELD} type="date" value={draft.date} disabled={busy || startedSaving}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })} /></label>
            {draft.programmeNotice && <p role="status" className="text-sm text-muted-foreground">{draft.programmeNotice}</p>}
            {draft.questions.length > 0 && !startedSaving && (
              <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <p className="text-sm font-medium">Tempo has a few questions</p>
                <ul className="list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                  {draft.questions.map((question) => <li key={question}>{question}</li>)}
                </ul>
                <label className={LABEL}>Your reply
                  <textarea rows={3} className={FIELD} value={answer} disabled={busy} maxLength={2500} onChange={(event) => setAnswer(event.target.value)} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" loading={busy} disabled={!answer.trim()} onClick={() => review(answer.trim())}>Update review</Button>
                  <Button variant="ghost" icon={<Mic aria-hidden />} disabled={busy || voice.state === "finishing"} onClick={voice.toggle}>{voice.state === "listening" ? "Stop dictation" : "Dictate reply"}</Button>
                </div>
                {voice.notice && <p role="status" className="text-sm text-muted-foreground">{voice.notice}</p>}
                {!answer.trim() && <p className="text-xs text-muted-foreground">You can also edit the entries below and leave optional details blank.</p>}
              </div>
            )}
            {draft.programme && (
              <label className="flex items-start gap-3 rounded-xl border border-border px-3 py-3 text-sm">
                <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={programmeSaved || programmeChosen}
                  disabled={busy || programmeSaved} onChange={(e) => setProgrammeChosen(e.target.checked)} />
                <span>{programmeSaved ? "Programme paused" : "Pause programme"} · {draft.programme.name}</span>
              </label>
            )}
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
                          {row.distanceM ? ` · ${row.distanceM} m` : ""}
                          {row.food.length > 0 ? ` · ${row.food.length} estimated food portions` : ""}
                          {status?.saved ? " · Saved" : ""}
                        </span>
                      </span>
                    </label>
                    {row.exercises.length > 0 && <ExerciseReviewTable exercises={row.exercises} />}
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
              {(chosen.length > 0 || pause) && (
                <Button onClick={submit} disabled={busy || !draft.date || Boolean(answer.trim())} loading={busy}>
                  {pause ? (chosen.length ? "Confirm and save changes" : "Confirm pause") : `Save ${chosen.length} ${chosen.length === 1 ? "entry" : "entries"}`}
                </Button>
              )}
              {!startedSaving && <Button variant="outline" disabled={busy} onClick={() => { setDraft(null); setAnswered([]); setAnswer(""); setError(null); }}>Edit report</Button>}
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

function ExerciseReviewTable({ exercises }: { exercises: ReviewedEntry["exercises"] }) {
  return (
    <table className="mt-3 w-full table-fixed border-collapse text-left text-xs">
      <thead className="text-muted-foreground">
        <tr><th className="w-[48%] pb-1">Exercise in order</th><th>Sets</th><th>kg</th><th>Rest</th></tr>
      </thead>
      <tbody>
        {exercises.map((item, index) => (
          <tr key={index} className="border-t border-border align-top">
            <td className="py-1.5 pr-1 [overflow-wrap:anywhere]">{index + 1}. {item.name}</td>
            <td className="py-1.5">{item.sets}{item.reps !== null ? ` × ${item.reps}` : item.durationSec !== null ? ` × ${item.durationSec}s` : ""}</td>
            <td className="py-1.5">{item.weightKg ?? "—"}</td>
            <td className="py-1.5">{item.restSec == null ? "—" : `${item.restSec}s`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
