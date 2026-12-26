"use client";

import { Handoff } from "../wear/handoff";

import { Check, ChevronLeft, Plus, Replace, StickyNote, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { uuidv7 } from "uuidv7";
import {
  abandonSessionAction,
  addExerciseToSessionAction,
  deleteSetAction,
  finishSessionAction,
  logSetAction,
  noteSessionExerciseAction,
  substituteExerciseAction,
} from "@/app/(app)/train/actions";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Sheet } from "@/components/sheet";
import { StepperInput } from "@/components/stepper-input";
import { Textarea } from "@/components/textarea";
import { toast } from "@/components/toast-stack";
import { mutate } from "@/offline/mutate";
import type { ExerciseView, SessionExerciseView, SessionView, SetView } from "@/modules/training";
import { FinishPain } from "./finish-pain";
import { useSecondClock } from "../today/use-clock";
import { primeAudio } from "./cues";
import { ExercisePicker } from "./exercise-picker";
import { formatKg, repRange, shortDate } from "./format";
import { CoachVoice } from "./coach-voice";
import { ExerciseGuide } from "./exercise-guide";
import { RestTimer, useRestTimer } from "./rest-timer";
import { RpePicker } from "./rpe-picker";
import { useTrainAction } from "./use-train-action";
import { useWakeLock } from "./use-wake-lock";

type Draft = { weight: number; reps: number; dur: number; rpe: number };
type PendingSet = SetView & { seId: string };

const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

const isTimed = (e: SessionExerciseView) => e.target?.durationSec != null && e.target.repsMax == null && e.target.repsMin == null;
const hasWeight = (e: SessionExerciseView) => e.loadType === "weight" || e.loadType === "assisted";

function lastTimeText(e: SessionExerciseView): string | null {
  const prev = e.previous;
  if (!prev) return null;
  const when = shortDate(prev.localDate);
  const sets = prev.sets;
  if (isTimed(e)) return `${when}: ${sets.map((s) => `${s.durationSec ?? "—"}s`).join(", ")}`;
  const weights = new Set(sets.map((s) => s.weightKg));
  if (weights.size === 1 && sets[0]?.weightKg != null) return `${when}: ${formatKg(sets[0].weightKg)} × ${sets.map((s) => s.reps ?? "—").join(", ")}`;
  return `${when}: ${sets.map((s) => `${s.weightKg != null ? `${s.weightKg}×` : ""}${s.reps ?? "—"}`).join(", ")}`;
}

function bestText(e: SessionExerciseView): string | null {
  const w = e.records.find((r) => r.type === "max_weight");
  const d = e.records.find((r) => r.type === "max_duration");
  const r = e.records.find((x) => x.type === "est_1rm");
  const parts = [w ? formatKg(w.value) : null, r ? `est. 1RM ${formatKg(r.value)}` : null, d ? `${d.value}s hold` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function defaultsFor(e: SessionExerciseView, logged: SetView[]): Draft {
  const last = logged[logged.length - 1];
  const prev = e.previous?.sets[logged.length] ?? e.previous?.sets[e.previous.sets.length - 1];
  return {
    weight: last?.weightKg ?? prev?.weightKg ?? 0,
    reps: last?.reps ?? prev?.reps ?? e.target?.repsMin ?? 10,
    dur: last?.durationSec ?? prev?.durationSec ?? e.target?.durationSec ?? 30,
    rpe: last?.rpe ?? prev?.rpe ?? e.target?.rpe ?? 7,
  };
}

export function GymSession({ session }: { session: SessionView }) {
  const router = useRouter();
  const { run } = useTrainAction();
  const [, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  useWakeLock(true);

  const now = useSecondClock();
  const rest = useRestTimer(session.id);
  const exercises = session.exercises;
  const [focusId, setFocusId] = useState<string | null>(() => (exercises.find((e) => e.sets.length < (e.target?.sets ?? 1)) ?? exercises[0])?.id ?? null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pending, setPending] = useState<Record<string, PendingSet>>({});
  const [picker, setPicker] = useState<"add" | "swap" | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);

  const focus = exercises.find((e) => e.id === focusId) ?? exercises[0] ?? null;

  const setsOf = (e: SessionExerciseView): SetView[] => {
    const have = new Set(e.sets.map((s) => s.id));
    const extra = Object.values(pending).filter((p) => p.seId === e.id && !have.has(p.id));
    return [...e.sets, ...extra].sort((a, b) => a.setIndex - b.setIndex);
  };
  const focusSets = useMemo(() => (focus ? setsOf(focus) : []), [focus, pending]); // eslint-disable-line react-hooks/exhaustive-deps -- setsOf reads `pending`

  const elapsed = now ? (now - new Date(session.startedAt).getTime() - session.pausedMs) / 1000 : 0;
  const draft = focus ? (drafts[focus.id] ?? defaultsFor(focus, focusSets)) : null;
  const patchDraft = (p: Partial<Draft>) => focus && draft && setDrafts((d) => ({ ...d, [focus.id]: { ...draft, ...p } }));

  const logSet = async () => {
    if (!focus || !draft) return;
    primeAudio();
    const timed = isTimed(focus);
    const id = uuidv7();
    const at = new Date().toISOString();
    const optimistic: PendingSet = {
      id, seId: focus.id, setIndex: focusSets.length, kind: "working",
      reps: timed ? null : draft.reps, weightKg: hasWeight(focus) ? draft.weight : null, durationSec: timed ? draft.dur : null,
      distanceM: null, rpe: draft.rpe, notes: null, version: 1, completedAt: at,
    };
    setPending((p) => ({ ...p, [id]: optimistic }));
    setDrafts((d) => {
      const { [focus.id]: _gone, ...rest } = d;
      void _gone;
      return rest;
    });
    rest.start(focus.target?.restSec ?? 90);
    const input = {
      id, sessionExerciseId: focus.id, kind: "working" as const, reps: optimistic.reps, weightKg: optimistic.weightKg, durationSec: optimistic.durationSec, rpe: optimistic.rpe, at,
    };
    // Offline the set is queued (same id) and shows from `pending` until it syncs; no PR check until then.
    const res = await run(() => mutate({ name: "set.log", payload: input, fallback: { set: optimistic, prs: [] } }, () => logSetAction(input)));
    if (!res) {
      setPending((p) => {
        const { [id]: _drop, ...others } = p;
        void _drop;
        return others;
      });
      rest.clear();
      return;
    }
    if (res.prs.length) toast(`New personal record on ${focus.name}`, { type: "success" });
    refresh();
  };

  const deleteSet = async (s: SetView) => {
    const input = { id: s.id, baseVersion: s.version };
    if (await run(() => mutate({ name: "set.delete", payload: input, fallback: undefined }, () => deleteSetAction(input)))) refresh();
  };

  const pick = async (e: ExerciseView) => {
    if (picker === "add") {
      const id = uuidv7();
      if (await run(() => addExerciseToSessionAction({ id, sessionId: session.id, exerciseId: e.id }))) {
        setFocusId(id);
        refresh();
      }
    } else if (picker === "swap" && focus) {
      if (await run(() => substituteExerciseAction({ sessionExerciseId: focus.id, baseVersion: focus.version, newExerciseId: e.id }))) refresh();
    }
  };

  const finish = async () => {
    setBusy(true);
    const res = await run(() => finishSessionAction({ id: session.id, baseVersion: session.version, rpe, notes: notes || null }));
    setBusy(false);
    if (res) {
      rest.clear();
      router.push(`/train/history/${session.id}?done=1`);
    }
  };

  const discard = async () => {
    if (!confirmDiscard) return setConfirmDiscard(true);
    setBusy(true);
    const res = await run(() => abandonSessionAction({ id: session.id, baseVersion: session.version }));
    setBusy(false);
    if (res) {
      rest.clear();
      router.push("/train");
    }
  };

  const target = focus?.target;
  const restEnd = rest.rest ? rest.rest.startedAt + rest.rest.durationSec * 1000 : 0;
  const rests = rest.rest && restEnd > now ? rest.rest : null;
  const setRemaining = focus ? Math.max(0, (focus.target?.sets ?? 0) - focusSets.length) : 0;
  const timed = focus ? isTimed(focus) : false;
  const totalRows = focus ? Math.max(target?.sets ?? 3, focusSets.length + 1) : 0;

  return (
    <div className={`py-3 md:py-5 ${rest.rest ? "pb-28" : ""}`}>
      <div className="flex items-center gap-2">
        <Link href="/train" aria-label="Back to Train (the session stays open)" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-accent">
          <ChevronLeft aria-hidden className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[22px] leading-tight">{session.templateName ?? "Workout"}</h1>
          <p className="text-[13px] text-muted-foreground tabular-nums">{session.weekNumber ? `Week ${session.weekNumber} · ` : ""}{now ? clock(elapsed) : "0:00:00"}</p>
        </div>
        <Button className="min-h-11" onClick={() => setFinishOpen(true)}>Finish</Button>
      </div>

      {exercises.length > 0 && <Handoff disabled={busy} pause={rest.clear}
        offer={{id: session.id, version: session.version, focus: focus?.id, count: exercises.reduce((n, e) => n + setsOf(e).length, 0)}} />}
      <div className="mt-2">
        <CoachVoice active={restEnd > 0 && !finishOpen} phase={focus && restEnd ? {
          key: `${rest.rest?.startedAt}:${rests ? "rest" : "next"}`, name: focus.name,
          startedAt: rests?.startedAt ?? restEnd, seconds: rests?.durationSec ?? 1,
          rest: Boolean(rests), next: setRemaining ? focus.name : undefined, remainingSets: setRemaining,
        } : null} />
      </div>
      {exercises.length === 0 ? (
        <div className="mt-8 rounded-[10px] border border-dashed border-border p-8 text-center">
          <p className="font-display text-[22px]">An empty workout</p>
          <p className="mx-auto mt-1 max-w-sm text-[14px] text-muted-foreground">Add an exercise from the library to start logging sets.</p>
          <Button className="mt-4 min-h-11" icon={<Plus aria-hidden className="size-4" />} onClick={() => setPicker("add")}>Add exercise</Button>
        </div>
      ) : (
        <div className="mt-4 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
          <nav aria-label="Exercises" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:px-0">
            {exercises.map((e, i) => {
              const done = setsOf(e).length;
              const goal = e.target?.sets ?? 0;
              const active = e.id === focus?.id;
              return (
                <button
                  key={e.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => { setFocusId(e.id); setNotesOpen(false); }}
                  className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-3 text-left text-[14px] lg:w-full lg:rounded-[10px] ${active ? "border-foreground bg-card" : "border-border text-muted-foreground hover:bg-accent/50"}`}
                >
                  <span className="tabular-nums text-[12px]">{i + 1}</span>
                  <span className="max-w-[10rem] truncate lg:max-w-none lg:flex-1">{e.name}</span>
                  {goal > 0 && done >= goal ? <Check aria-label="Done" className="size-4 text-success" /> : <span className="text-[12px] tabular-nums">{done}/{goal || "—"}</span>}
                </button>
              );
            })}
            <button type="button" onClick={() => setPicker("add")} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-border px-3 text-[14px] text-muted-foreground hover:bg-accent/50 lg:rounded-[10px]">
              <Plus aria-hidden className="size-4" /> Add exercise
            </button>
          </nav>

          {focus && draft && (
            <section aria-label={focus.name} className="mt-3 rounded-[10px] border border-border bg-card p-4 sm:p-5 lg:mt-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-[26px] leading-tight">{focus.name}</h2>
                  <p className="text-[13px] text-muted-foreground">{[focus.primaryMuscles.slice(0, 3).join(" · "), focus.equipment].filter(Boolean).join(" · ")}</p>
                  {focus.substitutedFrom && <p className="text-[12px] text-muted-foreground">Swapped in for {focus.substitutedFrom.name}</p>}
                </div>
              </div>

              <dl className="mt-3 space-y-1 text-[14px]">
                {target && (
                  <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">Target</dt><dd className="tabular-nums">{target.sets} × {timed ? `${target.durationSec}s` : repRange(target.repsMin, target.repsMax) || "—"}{target.rpe ? ` @ RPE ${target.rpe}` : ""} · rest {target.restSec}s</dd></div>
                )}
                {lastTimeText(focus) && <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">Last time</dt><dd className="tabular-nums">{lastTimeText(focus)}</dd></div>}
                {bestText(focus) && <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">Best</dt><dd className="tabular-nums">{bestText(focus)}</dd></div>}
              </dl>
              {focus.suggestion?.text && <p className="mt-2 rounded-[8px] bg-muted px-3 py-2 text-[13px]">{focus.suggestion.text}</p>}
              <ExerciseGuide key={focus.exerciseId} exercise={focus} />

              <ol className="mt-4 space-y-2">
                {Array.from({ length: totalRows }, (_, i) => {
                  const s = focusSets[i];
                  if (s) {
                    return (
                      <li key={s.id} className="flex min-h-12 items-center gap-3 rounded-[8px] bg-muted/60 px-3">
                        <span className="w-12 text-[12px] font-medium text-muted-foreground uppercase">Set {i + 1}</span>
                        <span className="flex-1 text-[16px] tabular-nums">
                          {s.weightKg != null ? `${formatKg(s.weightKg)} × ` : ""}{s.reps != null ? `${s.reps} reps` : s.durationSec != null ? `${s.durationSec}s` : "—"}
                          {s.rpe != null && <span className="ml-2 text-[13px] text-muted-foreground">RPE {s.rpe}</span>}
                        </span>
                        <Check aria-hidden className="size-4 text-success" />
                        {!(s.id in pending) && (
                          <button type="button" aria-label={`Delete set ${i + 1}`} onClick={() => void deleteSet(s)} className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-accent">
                            <Trash2 aria-hidden className="size-4" />
                          </button>
                        )}
                      </li>
                    );
                  }
                  if (i === focusSets.length) {
                    return (
                      <li key="input" className="rounded-[8px] border border-border p-3">
                        <p className="text-[12px] font-medium text-muted-foreground uppercase">Set {i + 1}{i >= (target?.sets ?? 0) ? " (extra)" : ""}</p>
                        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                          {hasWeight(focus) && <StepperInput label="Weight (kg)" value={draft.weight} onValueChange={(v) => patchDraft({ weight: v })} min={0} max={500} step={2.5} unit="kg" format={{ maximumFractionDigits: 1 }} variant="field" />}
                          {timed ? (
                            <StepperInput label="Seconds" value={draft.dur} onValueChange={(v) => patchDraft({ dur: v })} min={1} max={3600} step={5} unit="s" variant="field" />
                          ) : (
                            <StepperInput label="Reps" value={draft.reps} onValueChange={(v) => patchDraft({ reps: v })} min={1} max={100} step={1} variant="field" />
                          )}
                          <StepperInput label="RPE" value={draft.rpe} onValueChange={(v) => patchDraft({ rpe: v })} min={1} max={10} step={0.5} variant="field" />
                        </div>
                        <Button className="mt-3 min-h-12 w-full" onClick={() => void logSet()}>Log set {i + 1}</Button>
                      </li>
                    );
                  }
                  return (
                    <li key={`later-${i}`} className="flex min-h-12 items-center rounded-[8px] border border-dashed border-border px-3 text-[13px] text-muted-foreground">Set {i + 1}</li>
                  );
                })}
              </ol>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="secondary" className="min-h-11" icon={<Replace aria-hidden className="size-4" />} disabled={focusSets.length > 0} onClick={() => setPicker("swap")}>Swap</Button>
                <Button variant="secondary" className="min-h-11" icon={<StickyNote aria-hidden className="size-4" />} onClick={() => setNotesOpen((o) => !o)}>Notes</Button>
                {focusSets.length > 0 && <span className="text-[12px] text-muted-foreground">Swap works before the first set.</span>}
              </div>
              {notesOpen && (
                <Textarea
                  key={focus.id}
                  className="mt-3"
                  label="Notes on this exercise"
                  minRows={2}
                  maxLength={500}
                  defaultValue={focus.notes ?? ""}
                  onBlur={(ev) => { const v = ev.target.value.trim(); if (v !== (focus.notes ?? "")) void run(() => noteSessionExerciseAction({ sessionExerciseId: focus.id, notes: v || null })).then((ok) => ok && refresh()); }}
                />
              )}
            </section>
          )}
        </div>
      )}

      {rest.rest && <RestTimer rest={rest.rest} onAdjust={rest.adjust} onClear={rest.clear} />}

      <ExercisePicker
        open={picker != null}
        onOpenChange={(o) => !o && setPicker(null)}
        title={picker === "swap" ? "Swap exercise" : "Add exercise"}
        defaultKind={picker === "swap" ? focus?.kind : ""}
        onPick={(e) => void pick(e)}
      />

      <Sheet
        open={finishOpen}
        onOpenChange={(o) => { setFinishOpen(o); if (!o) setConfirmDiscard(false); }}
        side="bottom"
        title="Finish workout"
        description={`${exercises.reduce((n, e) => n + setsOf(e).length, 0)} sets logged`}
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-between">
            <Button variant={confirmDiscard ? "destructive" : "ghost"} className="min-h-11" loading={busy && confirmDiscard} icon={<X aria-hidden className="size-4" />} onClick={() => void discard()}>
              {confirmDiscard ? "Tap again to discard" : "Discard workout"}
            </Button>
            <Button className="min-h-11" loading={busy && !confirmDiscard} onClick={() => void finish()}>Finish workout</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <RpePicker value={rpe} onChange={setRpe} label="How hard was the whole session?" />
          <Textarea label="Notes" minRows={2} maxLength={1000} value={notes} onValueChange={setNotes} />
          <FinishPain sessionId={session.id} kind={session.kind} />
          <Badge tone="neutral" size="sm">Not medical advice</Badge>
        </div>
      </Sheet>
    </div>
  );
}
