"use client";

import { Handoff } from "../wear/handoff";

import { Check, ChevronLeft, Pause, Play, RotateCcw, SkipForward, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { abandonSessionAction, finishSessionAction, pauseSessionAction, resumeSessionAction } from "@/app/(app)/train/actions";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Sheet } from "@/components/sheet";
import { Textarea } from "@/components/textarea";
import type { SessionView } from "@/modules/training";
import { FinishPain } from "./finish-pain";
import { useSecondClock } from "../today/use-clock";
import { CoachVoice } from "./coach-voice";
import { ExerciseGuide } from "./exercise-guide";
import { BreathGuide } from "./breath-guide";
import { cue, primeAudio, readStored, writeStored } from "./cues";
import { formatDuration } from "./format";
import { RpePicker } from "./rpe-picker";
import { useTrainAction } from "./use-train-action";
import { useWakeLock } from "./use-wake-lock";

type StepStatus = "done" | "skipped" | null;
type GState = { idx: number; endsAt: number | null; remainingMs: number; statuses: StepStatus[]; restSec?: number; resting?: boolean; started?: boolean; restarts?: number };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, "0")}`;

export function GuidedSession({ session }: { session: SessionView }) {
  const router = useRouter();
  const { run } = useTrainAction();
  const [, startRefresh] = useTransition();
  useWakeLock(true);
  const steps = session.steps;
  const key = `pulse.guided.${session.id}`;
  const now = useSecondClock();
  const [restChoice, setRestChoice] = useState(15);

  const [state, setState] = useState<GState | null>(null);
  useEffect(() => {
    const saved = readStored<GState>(key);
    const ok = saved && Array.isArray(saved.statuses) && saved.statuses.length === steps.length && typeof saved.idx === "number";
    const first = steps[0]?.durationSec ?? 60;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore or start after hydration (needs the client clock)
    setState(ok ? saved : { idx: 0, endsAt: null, started: false, remainingMs: first * 1000, statuses: steps.map(() => null) });
  }, [key, steps]);
  const update = (next: GState) => {
    setState(next);
    writeStored(key, next);
  };

  const [busy, setBusy] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState("");

  const finished = state != null && state.idx >= steps.length;
  const step = state && !finished ? steps[state.idx] : null;
  const resting = Boolean(state?.resting);
  const ready = state?.started === false;
  const phaseSeconds = resting ? state?.restSec ?? 15 : step?.durationSec ?? 0;
  const paused = state != null && state.endsAt == null && !finished && !ready;
  const remainingSec = state && step ? Math.min(phaseSeconds, Math.max(0, Math.ceil(
    (state.endsAt != null && now ? state.endsAt - now : state.remainingMs) / 1000,
  ))) : 0;

  const advance = (status: "done" | "skipped") => {
    if (!state) return;
    if (state.resting && step) {
      update({ ...state, resting: false, restSec: undefined, remainingMs: step.durationSec * 1000, endsAt: Date.now() + step.durationSec * 1000 });
      return;
    }
    const statuses = state.statuses.slice();
    statuses[state.idx] = status;
    const idx = state.idx + 1;
    const nextStep = steps[idx];
    const restMs = nextStep ? restChoice * 1000 : 0;
    update({ idx, statuses, started: true, resting: Boolean(nextStep), restSec: restChoice, endsAt: nextStep ? Date.now() + restMs : null, remainingMs: restMs });
    if (!nextStep) setFinishOpen(true);
  };

  const fired = useRef<number | null>(null);
  useEffect(() => {
    if (!state || !step || state.endsAt == null || !now) return;
    if (now >= state.endsAt && fired.current !== state.endsAt) {
      fired.current = state.endsAt;
      if (!state.resting) cue(state.idx + 1 >= steps.length ? "done" : "change");
      advance("done");
    }
  }); // advances when the wall clock passes the step end

  const togglePause = async () => {
    if (!state || !step) return;
    primeAudio();
    if (ready) {
      update({ ...state, started: true, resting: true, restSec: 5, remainingMs: 5000, endsAt: Date.now() + 5000 });
      return;
    }
    const wasPaused = paused;
    update(wasPaused ? { ...state, endsAt: Date.now() + state.remainingMs } : { ...state, endsAt: null, remainingMs: Math.max(0, (state.endsAt ?? Date.now()) - Date.now()) });
    setBusy(true);
    const ok = await run(() => (wasPaused ? resumeSessionAction : pauseSessionAction)({ id: session.id, baseVersion: session.version }));
    setBusy(false);
    if (ok) startRefresh(() => router.refresh());
  };

  const restartStep = () => {
    if (!state || !step || ready || resting) return;
    primeAudio();
    const remainingMs = step.durationSec * 1000;
    update({
      ...state,
      remainingMs,
      endsAt: paused ? null : Date.now() + remainingMs,
      restarts: (state.restarts ?? 0) + 1,
    });
  };

  const finish = async () => {
    setBusy(true);
    const res = await run(() => finishSessionAction({ id: session.id, baseVersion: session.version, rpe, notes: notes.trim() || null }));
    setBusy(false);
    if (res) {
      writeStored(key, null);
      router.push(`/train/history/${session.id}?done=1`);
    }
  };

  const discard = async () => {
    if (!confirmDiscard) return setConfirmDiscard(true);
    setBusy(true);
    const res = await run(() => abandonSessionAction({ id: session.id, baseVersion: session.version }));
    setBusy(false);
    if (res) {
      writeStored(key, null);
      router.push("/train");
    }
  };

  const doneCount = state?.statuses.filter((s) => s === "done").length ?? 0;
  const next = state ? steps[state.idx + 1] : null;
  const stepStartedAt = state && step && state.endsAt != null ? state.endsAt - phaseSeconds * 1000 : 0;

  if (steps.length === 0) {
    return (
      <div className="py-6">
        <p className="font-display text-[22px]">This session has no steps</p>
        <p className="mt-1 text-[14px] text-muted-foreground">It was started without a guided routine. You can finish it now.</p>
        <Button className="mt-4 min-h-11" loading={busy} onClick={() => void finish()}>Finish</Button>
      </div>
    );
  }

  return (
    <div className="py-3 md:py-5">
      <div className="flex items-center gap-2">
        <Link href="/train" aria-label="Back to Train (the session stays open)" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-accent">
          <ChevronLeft aria-hidden className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[22px] leading-tight">{session.templateName ?? "Guided session"}</h1>
          <p className="text-[13px] text-muted-foreground tabular-nums">{state ? `Step ${Math.min(state.idx + 1, steps.length)} of ${steps.length}` : "Getting ready"}</p>
        </div>
        <Button variant="secondary" className="min-h-11" icon={<Square aria-hidden className="size-4" />} onClick={() => setFinishOpen(true)}>End</Button>
      </div>

      {state && step && <Handoff disabled={busy || !!session.pausedAt} pause={() => {
        if (state.endsAt) update({...state, endsAt: null, remainingMs: Math.max(0, state.endsAt - Date.now())});
      }} offer={{id: session.id, version: session.version, done: doneCount, index: state.idx, extraRestSec: restChoice,
        remaining: !resting && remainingSec ? remainingSec : undefined}} />}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">Rest between steps
          <select value={restChoice} onChange={(event) => setRestChoice(Number(event.target.value))}
            className="min-h-10 rounded-md border border-border bg-background px-2 text-foreground">
            <option value={15}>15 seconds</option><option value={30}>30 seconds</option>
          </select>
        </label>
        <CoachVoice phase={step && state ? {
          key: `${state.idx}:${resting ? "rest" : "work"}:${state.restarts ?? 0}`, name: step.name, seconds: phaseSeconds, startedAt: stepStartedAt,
          rest: resting, next: resting ? step.name : undefined, remainingSets: resting ? steps.length - state.idx : undefined,
          pacing: resting ? undefined : step.pacing,
        } : null} active={Boolean(state?.endsAt) && !finishOpen} complete={finished} />
      </div>
      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-label="Current step" className="rounded-[14px] border border-border bg-card p-5 text-center sm:p-8">
          {!state ? (
            <p className="text-[14px] text-muted-foreground" role="status">Starting…</p>
          ) : finished ? (
            <>
              <Badge tone="success">All steps complete</Badge>
              <p className="mt-4 font-display text-[40px] leading-tight">Well done</p>
              <p className="mt-2 text-[14px] text-muted-foreground">Finish to save this session.</p>
              <Button className="mt-5 min-h-12" onClick={() => setFinishOpen(true)}>Finish session</Button>
            </>
          ) : step && (
            <>
              <h2 className="font-display text-[30px] leading-tight sm:text-[36px]">{resting ? (phaseSeconds === 5 ? "Get ready" : "Rest") : step.name}</h2>
              {resting && <p className="text-sm text-muted-foreground">Next · {step.name}</p>}
              {!resting && step.notes && <p className="text-[13px] text-muted-foreground">{step.notes}</p>}
              <p role="timer" className="mt-4 font-display text-[72px] leading-none tabular-nums sm:text-[96px]">{mmss(remainingSec)}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{resting ? "until the next step" : "left in this step"}{paused ? " (paused)" : ""}</p>

              {!resting && !ready && step.pacing && (
                <div className="mt-6">
                  <BreathGuide inSec={step.pacing.inSec} outSec={step.pacing.outSec} startedAt={stepStartedAt} paused={paused} />
                </div>
              )}
              {!resting && step.kind !== "breathwork" && <ExerciseGuide key={step.exerciseId} exercise={step} />}
              {!resting && step.kind === "breathwork" && step.instructions && <p className="mx-auto mt-5 max-w-prose text-sm text-muted-foreground">{step.instructions}</p>}

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button variant="secondary" className="min-h-12 min-w-28" loading={busy} icon={paused || ready ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />} onClick={() => void togglePause()}>
                  {ready ? "Play" : paused ? "Resume" : "Pause"}
                </Button>
                {!ready && !resting && <Button variant="outline" className="min-h-12" disabled={busy} icon={<RotateCcw aria-hidden className="size-4" />} onClick={restartStep}>Restart step</Button>}
                {!ready && <Button className="min-h-12" icon={<Check aria-hidden className="size-4" />} onClick={() => advance("done")}>{resting ? "Start now" : "Done"}</Button>}
                {!ready && !resting && <Button variant="ghost" className="min-h-12" icon={<SkipForward aria-hidden className="size-4" />} onClick={() => advance("skipped")}>Skip</Button>}
              </div>
              {next && <p className="mt-5 text-[13px] text-muted-foreground">Next: {next.name} · {formatDuration(next.durationSec)}</p>}
            </>
          )}
        </section>

        <aside aria-label="All steps">
          <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{doneCount} of {steps.length} done</p>
          <ol className="mt-2 max-h-[60vh] divide-y divide-border overflow-y-auto border-y border-border">
            {steps.map((s, i) => {
              const status = state?.statuses[i] ?? null;
              const current = state != null && !finished && state.idx === i;
              return (
                <li key={`${s.exerciseId}-${i}`} aria-current={current ? "step" : undefined} className={`flex min-h-11 items-center gap-2 py-2 text-[14px] ${current ? "font-medium" : status ? "text-muted-foreground" : ""}`}>
                  <span className="w-5 text-[12px] tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="text-[12px] tabular-nums text-muted-foreground">{formatDuration(s.durationSec)}</span>
                  {status === "done" && <Check aria-label="Done" className="size-4 text-success" />}
                  {status === "skipped" && <span className="text-[12px] text-muted-foreground">Skipped</span>}
                </li>
              );
            })}
          </ol>
        </aside>
      </div>

      <Sheet
        open={finishOpen}
        onOpenChange={(o) => { setFinishOpen(o); if (!o) setConfirmDiscard(false); }}
        side="bottom"
        title="Finish session"
        description={`${doneCount} of ${steps.length} steps done`}
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-between">
            <Button variant={confirmDiscard ? "destructive" : "ghost"} className="min-h-11" loading={busy && confirmDiscard} onClick={() => void discard()}>
              {confirmDiscard ? "Tap again to discard" : "Discard session"}
            </Button>
            <Button className="min-h-11" loading={busy && !confirmDiscard} onClick={() => void finish()}>Finish session</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <RpePicker value={rpe} onChange={setRpe} label="How hard did it feel? (optional)" />
          <Textarea label="Notes" minRows={2} maxLength={1000} value={notes} onValueChange={setNotes} />
          <FinishPain sessionId={session.id} kind={session.kind} />
        </div>
      </Sheet>
    </div>
  );
}
