"use client";

import { Handoff } from "../wear/handoff";

import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { abandonSessionAction, finishSessionAction } from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import type { SessionView } from "@/modules/training/application/sessions";
import { flowResultSchema, flowSegments, type FlowSegment, type WorkoutFlow } from "@/modules/training/domain/flow";
import { BreathGuide } from "./breath-guide";
import { CoachVoice } from "./coach-voice";
import { ExerciseGuide } from "./exercise-guide";
import { Field, fieldClass } from "./coach-ui";
import { TrainHeader } from "./train-header";
import { useTrainAction } from "./use-train-action";
import { useWakeLock } from "./use-wake-lock";

const progressSchema = z.object({
  index: z.number().int().min(0),
  runningSince: z.number().nullable(),
  segmentMs: z.number().min(0),
  totalMs: z.number().min(0),
  results: z.array(flowResultSchema).max(60),
  extraRestSec: z.number().int().min(0).max(30).default(0),
  restarts: z.number().int().nonnegative().default(0),
});
type Progress = z.output<typeof progressSchema>;
const initial: Progress = { index: 0, runningSince: null, segmentMs: 0, totalMs: 0, results: [], extraRestSec: 0, restarts: 0 };

function elapsed(progress: Progress, now: number) {
  return progress.segmentMs + (progress.runningSince == null ? 0 : Math.max(0, now - progress.runningSince));
}

function next(progress: Progress, segment: FlowSegment, now: number, count: number, options: { reps?: number; weight?: number | null; skip?: boolean } = {}): Progress {
  const spent = Math.min(elapsed(progress, now), segment.durationSec == null ? Infinity : segment.durationSec * 1000);
  const result = segment.type === "work" && !options.skip ? {
    stepIndex: segment.stepIndex,
    setIndex: segment.setIndex,
    durationSec: segment.durationSec == null ? null : Math.round(spent / 1000),
    reps: options.reps ?? null,
    weightKg: options.weight ?? null,
  } : null;
  return {
    extraRestSec: progress.extraRestSec,
    index: progress.index + 1,
    runningSince: progress.index + 1 < count ? now : null,
    segmentMs: 0,
    totalMs: progress.totalMs + spent,
    results: result ? [...progress.results, result] : progress.results,
    restarts: 0,
  };
}

function clockLabel(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function FlowPlayer({ session, flow }: { session: SessionView; flow: WorkoutFlow }) {
  const router = useRouter();
  const { run, pending } = useTrainAction();
  const [progress, setProgress] = useState<Progress>(initial);
  const [loaded, setLoaded] = useState(false);
  const [time, setTime] = useState(0);
  const [readyAt, setReadyAt] = useState<number | null>(null);
  const [reps, setReps] = useState("");
  const [weight, setWeight] = useState("");
  const [rpe, setRpe] = useState("");
  const [notes, setNotes] = useState("");
  const [discard, setDiscard] = useState(false);
  const key = `pulse:workout-player:v1:${session.id}`;
  const guided = flow.kind === "yoga" || flow.kind === "mobility" || flow.kind === "breathwork";
  const defaultRest = guided ? 15 : 0;
  const segments = useMemo(() => flowSegments(flow, progress.extraRestSec), [flow, progress.extraRestSec]);
  const segment = segments[progress.index];
  const rest = segment?.type === "rest";
  const active = progress.runningSince !== null;
  const preparing = readyAt !== null;
  const started = active || progress.index > 0 || progress.segmentMs > 0 || progress.restarts > 0;
  const canRestart = started && !preparing && !rest && segment?.durationSec != null;
  const rawRemaining = segment?.durationSec == null ? null : segment.durationSec * 1000 - elapsed(progress, time);
  const remaining = rawRemaining == null ? null : Math.max(0, Math.ceil(rawRemaining / 1000));
  useWakeLock((active || preparing) && Boolean(segment));

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const cached = progressSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
        if (cached.success && cached.data.index <= flowSegments(flow, cached.data.extraRestSec).length) {
          const state = cached.data;
          const unused = state.index === 0 && state.runningSince === null && state.segmentMs === 0 && state.restarts === 0;
          setProgress(unused ? { ...state, extraRestSec: defaultRest } : state);
        } else setProgress({ ...initial, extraRestSec: defaultRest });
      } catch {
        // A blocked storage API or invalid cache leaves the session ready to play.
      }
      setTime(Date.now());
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [defaultRest, flow, key]);
  useEffect(() => {
    if (readyAt === null) return;
    const tick = () => {
      const now = Date.now();
      setTime(now);
      if (now >= readyAt + 5000) {
        setReadyAt(null);
        setProgress((current) => ({ ...current, runningSince: current.runningSince ?? readyAt + 5000 }));
      }
    };
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [readyAt]);

  useEffect(() => {
    if (!loaded) return;
    try { sessionStorage.setItem(key, JSON.stringify(progress)); } catch { /* Storage may be unavailable. */ }
  }, [key, loaded, progress]);

  useEffect(() => {
    if (!active || !segment || segment.durationSec == null) return;
    const tick = () => {
      const now = Date.now();
      setTime(now);
      const duration = segment.durationSec;
      if (duration == null) return;
      if (elapsed(progress, now) >= duration * 1000) {
        setProgress((current) => current === progress ? next(progress, segment, now, segments.length) : current);
        navigator.vibrate?.(100);
      }
    };
    const id = window.setInterval(tick, 150);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active, progress, segment, segments.length]);

  function toggle() {
    const now = Date.now();
    setTime(now);
    if (preparing) {
      setReadyAt(null);
      return;
    }
    if (!started) {
      setReadyAt(now);
      return;
    }
    setProgress(active
      ? { ...progress, segmentMs: elapsed(progress, now), runningSince: null }
      : { ...progress, runningSince: now });
  }

  function advance(skip = false) {
    if (!segment) return;
    const now = Date.now();
    setTime(now);
    setProgress(next(progress, segment, now, segments.length, {
      skip, reps: segment.step.reps == null ? undefined : Number(reps || segment.step.reps),
      weight: weight ? Number(weight) : null,
    }));
    setReps("");
    setWeight("");
  }

  function restartStep() {
    const now = Date.now();
    setTime(now);
    setProgress((current) => current !== progress ? current : {
      ...current,
      runningSince: current.runningSince === null ? null : now,
      segmentMs: 0,
      restarts: current.restarts + 1,
    });
  }

  function clear() {
    try { sessionStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
  }

  async function finish() {
    const result = await run(() => finishSessionAction({
      id: session.id, baseVersion: session.version, flowResults: progress.results,
      flowActiveSec: Math.round(progress.totalMs / 1000), rpe: rpe ? Number(rpe) : null, notes,
    }));
    if (result) {
      clear();
      router.replace(`/train/history/${session.id}?done=1`);
    }
  }

  async function abandon() {
    if (!discard) return setDiscard(true);
    if (await run(() => abandonSessionAction({ id: session.id, baseVersion: session.version }))) {
      clear();
      router.replace("/train");
    }
  }

  const workCount = segments.filter((item) => item.type === "work").length;
  const workDone = segments.slice(0, progress.index).filter((item) => item.type === "work").length;
  const nextWork = segments.slice(progress.index + 1).find((item) => item.type === "work");
  const guide = session.flowGuides?.find((item) => item.id === segment?.step.exerciseId);
  const name = segment?.step.name ?? "";
  const pacing = segment?.step.pacing ?? (/gentle.*breath|diaphragmatic|pranayam|alternate.nostril|bhramari|extended.exhale/i.test(name)
    && !/hold|kapalabhati|bhastrika/i.test(name) ? { inSec: 4, outSec: /bhramari|extended.exhale/i.test(name) ? 6 : 4 } : undefined);
  const startedAt = (progress.runningSince ?? time) - progress.segmentMs;

  return (
    <div className="space-y-5 py-4 md:py-6">
      <TrainHeader title={flow.name} breadcrumbs={[{ label: "Train", href: "/train" }]} />
      {segment && loaded && <Handoff disabled={pending || preparing} pause={() => { if (active) toggle(); }}
        offer={{id: session.id, version: session.version, results: progress.results, index: progress.index,
          totalMs: progress.totalMs + elapsed(progress, time), extraRestSec: progress.extraRestSec,
          remaining: !rest && remaining ? remaining : undefined}} />}
      <section className={`mx-auto max-w-2xl space-y-5 rounded-2xl border p-5 sm:p-8 ${rest ? "border-primary/35 bg-primary/5" : "border-border bg-card"}`} aria-labelledby="player-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CoachVoice phase={segment ? {
            key: preparing ? "ready" : `${progress.index}:${progress.restarts}`, name, startedAt: readyAt ?? startedAt,
            seconds: preparing ? 5 : segment.durationSec, rest: preparing || rest,
            next: nextWork?.step.name, remainingSets: workCount - workDone, pacing: rest || preparing ? undefined : pacing,
          } : null} active={active || preparing} complete={!segment && loaded} />
          {guided && !started && !preparing && <Field label="Rest for steps without one">
            <select className={fieldClass} value={progress.extraRestSec}
              onChange={(event) => setProgress({ ...progress, extraRestSec: Number(event.target.value) })}>
              <option value={0}>As planned</option><option value={15}>15 seconds</option><option value={30}>30 seconds</option>
            </select>
          </Field>}
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-sm text-muted-foreground">
            <span>{segment ? (rest ? "Recovery" : "Workout") : "Session complete"}</span>
            <span className="tabular-nums">{workDone} / {workCount} sets</span>
          </div>
          <progress className="block h-1.5 w-full accent-primary" value={workDone} max={workCount} aria-label="Workout progress" />
        </div>
        {segment ? (
          <>
            <div className="space-y-2 py-4 text-center">
              <h2 id="player-heading" aria-live="polite" className="font-display text-3xl">{preparing ? "Get ready" : rest ? "Rest" : segment.step.name}</h2>
              {segment.step.sets > 1 && !rest && <p className="text-sm text-muted-foreground">Set {segment.setIndex + 1} of {segment.step.sets}</p>}
              <p className="font-display text-6xl tabular-nums sm:text-8xl" role="timer">{preparing ? clockLabel(Math.max(0, Math.ceil(((readyAt ?? 0) + 5000 - time) / 1000))) : remaining == null ? `${segment.step.reps} reps` : clockLabel(remaining)}</p>
              {!rest && segment.step.notes && <p className="mx-auto max-w-md text-sm text-muted-foreground">{segment.step.notes}</p>}
              {(preparing || nextWork) && <p className="text-sm text-muted-foreground">Next up · {preparing ? name : nextWork?.step.name}</p>}
            </div>
            {!preparing && !rest && pacing && started && (
              <BreathGuide inSec={pacing.inSec} outSec={pacing.outSec} startedAt={startedAt} paused={!active} />
            )}
            {!preparing && !rest && !pacing && <ExerciseGuide key={name} exercise={{ ...guide, name }} />}
            {segment.step.reps != null && !rest && started && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Reps completed"><input className={fieldClass} type="number" min={0} max={1000} value={reps} placeholder={String(segment.step.reps)} onChange={(event) => setReps(event.target.value)} /></Field>
                <Field label="Weight (kg)"><input className={fieldClass} type="number" min={0} max={1000} step="any" value={weight} onChange={(event) => setWeight(event.target.value)} /></Field>
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="lg" onClick={toggle} disabled={!loaded}>{preparing ? "Cancel countdown" : active ? "Pause" : started ? "Resume" : "Play"}</Button>
              {canRestart && <Button variant="outline" size="lg" icon={<RotateCcw aria-hidden className="size-4" />} onClick={restartStep}>Restart step</Button>}
              <Button variant="outline" size="lg" disabled={!started || (reps !== "" && (!Number.isInteger(Number(reps)) || Number(reps) < 0 || Number(reps) > 1000)) || (weight !== "" && (Number(weight) < 0 || Number(weight) > 1000))} onClick={() => advance(rest)}>{rest ? "Skip rest" : "Next"}</Button>
              {!rest && started && <Button variant="ghost" size="lg" onClick={() => advance(true)}>Skip set</Button>}
            </div>
            {started && progress.results.length > 0 && (
              <Button variant="ghost" onClick={() => setProgress({ ...progress, index: segments.length, runningSince: null })}>Finish early</Button>
            )}
          </>
        ) : (
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void finish(); }}>
            <h2 id="player-heading" className="font-display text-3xl">Save this workout</h2>
            <p className="text-sm text-muted-foreground">{progress.results.length} sets completed · {clockLabel(Math.round(progress.totalMs / 1000))} elapsed</p>
            <Field label="Effort (1–10)"><input className={fieldClass} type="number" min={1} max={10} value={rpe} onChange={(event) => setRpe(event.target.value)} /></Field>
            <Field label="Notes"><textarea className={fieldClass} rows={2} value={notes} maxLength={1000} onChange={(event) => setNotes(event.target.value)} /></Field>
            <Button size="lg" type="submit" loading={pending}>Save to history</Button>
          </form>
        )}
        <div className="border-t border-border pt-2">
          <Button size="sm" variant={discard ? "destructive" : "ghost"} disabled={pending} onClick={() => void abandon()}>
            {discard ? "Confirm discard" : "Discard workout"}
          </Button>
        </div>
      </section>
    </div>
  );
}
