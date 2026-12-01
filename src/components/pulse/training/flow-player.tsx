"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { abandonSessionAction, finishSessionAction } from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import type { SessionView } from "@/modules/training/application/sessions";
import { flowResultSchema, flowSegments, type FlowSegment, type WorkoutFlow } from "@/modules/training/domain/flow";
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
});
type Progress = z.output<typeof progressSchema>;
const initial: Progress = { index: 0, runningSince: null, segmentMs: 0, totalMs: 0, results: [] };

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
    index: progress.index + 1,
    runningSince: progress.index + 1 < count ? now : null,
    segmentMs: 0,
    totalMs: progress.totalMs + spent,
    results: result ? [...progress.results, result] : progress.results,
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
  const [reps, setReps] = useState("");
  const [weight, setWeight] = useState("");
  const [rpe, setRpe] = useState("");
  const [notes, setNotes] = useState("");
  const [discard, setDiscard] = useState(false);
  const key = `pulse:workout-player:v1:${session.id}`;
  const segments = useMemo(() => flowSegments(flow), [flow]);
  const segment = segments[progress.index];
  const rest = segment?.type === "rest";
  const active = progress.runningSince !== null;
  const started = active || progress.index > 0 || progress.segmentMs > 0;
  const rawRemaining = segment?.durationSec == null ? null : segment.durationSec * 1000 - elapsed(progress, time);
  const remaining = rawRemaining == null ? null : Math.max(0, Math.ceil(rawRemaining / 1000));
  useWakeLock(active && Boolean(segment));

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const cached = progressSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
        if (cached.success && cached.data.index <= segments.length) setProgress(cached.data);
      } catch {
        // A blocked storage API or invalid cache leaves the session ready to play.
      }
      setTime(Date.now());
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [key, segments.length]);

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

  return (
    <div className="space-y-5 py-4 md:py-6">
      <TrainHeader title={flow.name} breadcrumbs={[{ label: "Train", href: "/train" }]} />
      <section className={`mx-auto max-w-2xl space-y-5 rounded-2xl border p-5 sm:p-8 ${rest ? "border-primary/35 bg-primary/5" : "border-border bg-card"}`} aria-labelledby="player-heading">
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
              <h2 id="player-heading" aria-live="polite" className="font-display text-3xl">{rest ? "Rest" : segment.step.name}</h2>
              {segment.step.sets > 1 && !rest && <p className="text-sm text-muted-foreground">Set {segment.setIndex + 1} of {segment.step.sets}</p>}
              <p className="font-display text-6xl tabular-nums sm:text-8xl" role="timer">{remaining == null ? `${segment.step.reps} reps` : clockLabel(remaining)}</p>
              {!rest && segment.step.notes && <p className="mx-auto max-w-md text-sm text-muted-foreground">{segment.step.notes}</p>}
              {nextWork && <p className="text-sm text-muted-foreground">Next up · {nextWork.step.name}</p>}
            </div>
            {segment.step.reps != null && !rest && started && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Reps completed"><input className={fieldClass} type="number" min={0} max={1000} value={reps} placeholder={String(segment.step.reps)} onChange={(event) => setReps(event.target.value)} /></Field>
                <Field label="Weight (kg)"><input className={fieldClass} type="number" min={0} max={1000} step="any" value={weight} onChange={(event) => setWeight(event.target.value)} /></Field>
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="lg" onClick={toggle} disabled={!loaded}>{active ? "Pause" : started ? "Resume" : "Play"}</Button>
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
