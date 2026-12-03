"use client";

import { ChevronLeft, Pause, Play, RotateCcw, SkipForward, Square } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { abandonSessionAction, finishSessionAction, pauseSessionAction, resumeSessionAction } from "@/app/(app)/train/actions";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { SegmentedControl } from "@/components/segmented-control";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { buildTimeline, formatClock, formatPace, intervalAt, pace, type RunPrescription } from "@/modules/training/domain/run";
import type { SessionView } from "@/modules/training";
import { FinishPain } from "./finish-pain";
import { useSecondClock } from "../today/use-clock";
import { cue, primeAudio, readStored, writeStored } from "./cues";
import { formatDuration } from "./format";
import { RpePicker } from "./rpe-picker";
import { useTrainAction } from "./use-train-action";
import { useWakeLock } from "./use-wake-lock";

const TYPE_LABEL: Record<string, string> = { warmup: "Warm-up walk", run: "Run", walk: "Walk", cooldown: "Cool-down walk" };
const TYPE_TONE: Record<string, "primary" | "success" | "neutral"> = { warmup: "neutral", run: "primary", walk: "success", cooldown: "neutral" };
const RUN_TYPES = [
  { value: "run_walk", label: "Run-walk" },
  { value: "easy", label: "Easy run" },
  { value: "recovery", label: "Recovery" },
  { value: "long", label: "Long run" },
  { value: "tempo", label: "Tempo" },
];

type RunTypeValue = "easy" | "run_walk" | "tempo" | "long" | "recovery";
type Skips = { offsetSec: number; log: Record<number, number> };

export function RunSession({ session }: { session: SessionView }) {
  const router = useRouter();
  const { run } = useTrainAction();
  const [, startRefresh] = useTransition();
  useWakeLock(true);
  const now = useSecondClock();
  const key = `pulse.run.${session.id}`;

  const [skips, setSkips] = useState<Skips>({ offsetSec: 0, log: {} });
  useEffect(() => {
    const saved = readStored<Skips>(key);
    if (saved && typeof saved.offsetSec === "number") setSkips(saved); // eslint-disable-line react-hooks/set-state-in-effect -- restore after hydration
  }, [key]);

  const timeline = useMemo(() => {
    const p = session.prescription as { blocks?: unknown; repeat?: number } | null;
    return p && Array.isArray(p.blocks) ? buildTimeline(p as unknown as RunPrescription) : null;
  }, [session.prescription]);

  const paused = session.pausedAt != null;
  const startedAt = new Date(session.startedAt).getTime();
  const openPauseMs = paused ? Math.max(0, now - new Date(session.pausedAt as string).getTime()) : 0;
  const wallSec = now ? Math.max(0, (now - startedAt - session.pausedMs - openPauseMs) / 1000) : 0;
  const elapsed = wallSec + skips.offsetSec;
  const pos = timeline ? intervalAt(timeline, elapsed) : null;
  const total = timeline?.totalSec ?? null;

  const lastIndex = useRef<number | null>(null);
  const doneCued = useRef(false);
  useEffect(() => {
    if (!pos || !now) return;
    if (pos.done) {
      if (!doneCued.current) {
        doneCued.current = true;
        cue("done");
      }
      return;
    }
    if (lastIndex.current != null && lastIndex.current !== pos.index) cue("change");
    lastIndex.current = pos.index;
  }, [pos?.index, pos?.done, now]); // eslint-disable-line react-hooks/exhaustive-deps -- cue on interval change only

  const [busy, setBusy] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [km, setKm] = useState("");
  const [hr, setHr] = useState("");
  const [environment, setEnvironment] = useState<"outdoor" | "treadmill">((session.run?.environment as "outdoor" | "treadmill" | null) ?? "outdoor");
  const [surface, setSurface] = useState("");
  const [runType, setRunType] = useState(session.run?.runType ?? "run_walk");
  const [rpe, setRpe] = useState<number | null>(null);

  const togglePause = async () => {
    primeAudio();
    setBusy(true);
    const ok = await run(() => (paused ? resumeSessionAction : pauseSessionAction)({ id: session.id, baseVersion: session.version }));
    setBusy(false);
    if (ok) startRefresh(() => router.refresh());
  };

  const skipInterval = () => {
    if (!pos || pos.done || !timeline) return;
    const iv = timeline.intervals[pos.index];
    if (!iv) return;
    const next: Skips = { offsetSec: skips.offsetSec + pos.remainingSec, log: { ...skips.log, [pos.index]: Math.max(0, Math.round(elapsed - iv.startSec)) } };
    setSkips(next);
    writeStored(key, next);
  };

  const restartInterval = () => {
    if (!pos || pos.done || !timeline) return;
    const interval = timeline.intervals[pos.index];
    if (!interval) return;
    const next: Skips = { ...skips, offsetSec: interval.startSec - wallSec };
    setSkips(next);
    writeStored(key, next);
  };

  const distanceM = km.trim() === "" || Number.isNaN(Number(km)) ? null : Math.round(Number(km) * 1000);
  const durationSec = Math.round(wallSec);
  const livePace = pace(distanceM, durationSec);

  const intervals = useMemo(() => {
    if (!timeline) return undefined;
    const cur = pos && !pos.done ? pos.index : timeline.intervals.length;
    return timeline.intervals.map((iv) => {
      const logged = skips.log[iv.index];
      let actual: number | null;
      if (logged != null) actual = logged;
      else if (iv.index < cur) actual = iv.sec;
      else if (iv.index === cur) actual = Math.max(0, Math.round(elapsed - iv.startSec));
      else actual = null;
      return { type: iv.type, plannedSec: iv.sec, actualSec: actual };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed when the sheet opens
  }, [finishOpen]);

  const finish = async () => {
    setBusy(true);
    const hrNum = hr.trim() === "" ? null : Math.round(Number(hr));
    const res = await run(() =>
      finishSessionAction({
        id: session.id,
        baseVersion: session.version,
        rpe,
        run: {
          environment,
          runType: runType as RunTypeValue,
          distanceM,
          durationSec,
          avgHr: hrNum != null && hrNum >= 20 && hrNum <= 250 ? hrNum : null,
          surface: surface.trim() || null,
        },
        intervals,
      }),
    );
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

  const reps = timeline ? timeline.intervals.filter((i) => i.type === "run").length : 0;

  return (
    <div className="py-3 md:py-5">
      <div className="flex items-center gap-2">
        <Link href="/train" aria-label="Back to Train (the session stays open)" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-accent">
          <ChevronLeft aria-hidden className="size-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[22px] leading-tight">{session.templateName ?? "Run"}</h1>
          <p className="text-[13px] text-muted-foreground">
            {timeline ? `${reps} run intervals${session.weekNumber ? ` · week ${session.weekNumber}` : ""}` : "Free run, time only"}
          </p>
        </div>
        <Button variant="secondary" className="min-h-11" icon={<Square aria-hidden className="size-4" />} onClick={() => setFinishOpen(true)}>End</Button>
      </div>

      <section aria-label="Interval timer" className="mx-auto mt-6 max-w-xl rounded-[14px] border border-border bg-card px-5 py-8 text-center">
        {pos ? (
          pos.done ? (
            <>
              <Badge tone="success">Finished</Badge>
              <p className="mt-4 font-display text-[44px] leading-none">Nice work</p>
              <p className="mt-3 text-[14px] text-muted-foreground">Tap End to log distance and how it felt.</p>
            </>
          ) : (
            <>
              <Badge tone={paused ? "warning" : TYPE_TONE[pos.type]}>{paused ? "Paused" : TYPE_LABEL[pos.type]}</Badge>
              <p className="mt-3 font-display text-[96px] leading-none tabular-nums sm:text-[128px]" aria-live="off">{formatClock(pos.remainingSec)}</p>
              <p className="mt-2 text-[14px] text-muted-foreground">remaining in interval</p>
            </>
          )
        ) : (
          <>
            <Badge tone={paused ? "warning" : "primary"}>{paused ? "Paused" : "Running"}</Badge>
            <p className="mt-3 font-display text-[96px] leading-none tabular-nums sm:text-[128px]">{formatClock(elapsed)}</p>
            <p className="mt-2 text-[14px] text-muted-foreground">elapsed</p>
          </>
        )}

        {timeline && pos && (
          <div className="mt-6">
            <p className="text-[14px] tabular-nums text-muted-foreground">
              Interval {pos.index + 1} of {timeline.intervals.length}
              {pos.next ? ` · Next: ${TYPE_LABEL[pos.next.type]} ${formatClock(pos.next.sec)}` : pos.done ? "" : " · Last one"}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5" role="img" aria-label={`Interval ${pos.index + 1} of ${timeline.intervals.length}`}>
              {timeline.intervals.map((iv) => (
                <span
                  key={iv.index}
                  className={`size-2.5 rounded-full ${iv.index < pos.index || pos.done ? "bg-foreground" : iv.index === pos.index ? "bg-primary ring-2 ring-primary/30" : "bg-muted-foreground/30"}`}
                />
              ))}
            </div>
            <p className="mt-3 text-[13px] tabular-nums text-muted-foreground">Elapsed {formatClock(Math.min(elapsed, total ?? elapsed))} / {formatClock(total ?? 0)}</p>
          </div>
        )}

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button variant="secondary" className="min-h-12 min-w-32" loading={busy} icon={paused ? <Play aria-hidden className="size-4" /> : <Pause aria-hidden className="size-4" />} onClick={() => void togglePause()}>
            {paused ? "Resume" : "Pause"}
          </Button>
          {pos && !pos.done && (
            <Button variant="outline" className="min-h-12" disabled={busy || !now} icon={<RotateCcw aria-hidden className="size-4" />} onClick={restartInterval}>Restart interval</Button>
          )}
          {timeline && (
            <Button variant="ghost" className="min-h-12" disabled={!pos || pos.done || paused} icon={<SkipForward aria-hidden className="size-4" />} onClick={skipInterval}>Skip interval</Button>
          )}
        </div>
      </section>
      <p className="mx-auto mt-4 max-w-xl text-center text-[12px] text-muted-foreground">
        Easy effort only: you should be able to talk. There is no GPS tracking, so you enter the distance yourself afterwards. Stop and rest if you feel pain in your shins, calves or feet.
      </p>

      <Sheet
        open={finishOpen}
        onOpenChange={(o) => { setFinishOpen(o); if (!o) setConfirmDiscard(false); }}
        side="right"
        width={460}
        title="Finish run"
        description={`${formatDuration(durationSec)} on the clock`}
        footer={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-between">
            <Button variant={confirmDiscard ? "destructive" : "ghost"} className="min-h-11" loading={busy && confirmDiscard} onClick={() => void discard()}>
              {confirmDiscard ? "Tap again to discard" : "Discard run"}
            </Button>
            <Button className="min-h-11" loading={busy && !confirmDiscard} onClick={() => void finish()}>Save run</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input label="Distance (km)" hint="From your treadmill or watch. Leave empty if you don't know." inputMode="decimal" value={km} onValueChange={setKm} />
          <p className="text-[14px] tabular-nums">
            Duration {formatDuration(durationSec)} (from the timer)
            {livePace ? ` · pace ${formatPace(livePace.secPerKm)} /km · ${livePace.kmh} km/h` : ""}
          </p>
          <Input label="Average heart rate (optional)" inputMode="numeric" value={hr} onValueChange={setHr} />
          <div>
            <p className="mb-2 text-[13px] font-medium">Where</p>
            <SegmentedControl label="Environment" block options={[{ value: "outdoor", label: "Outdoor" }, { value: "treadmill", label: "Treadmill" }]} value={environment} onValueChange={(v) => setEnvironment(v as "outdoor" | "treadmill")} />
          </div>
          <Input label="Surface" hint="For example road, track, trail or treadmill." value={surface} onValueChange={setSurface} maxLength={60} />
          <Select label="Run type" options={RUN_TYPES} value={runType} onValueChange={setRunType} />
          <RpePicker value={rpe} onChange={setRpe} label="How hard did it feel?" />
          <FinishPain sessionId={session.id} kind={session.kind} />
        </div>
      </Sheet>
    </div>
  );
}
