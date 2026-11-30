"use client";

import { Minus, Plus, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { cue, readStored, writeStored } from "./cues";
import { useSecondClock } from "../today/use-clock";

export type Rest = { startedAt: number; durationSec: number };

/** Wall-clock rest timer state that survives a reload (startedAt lives in localStorage). */
export function useRestTimer(sessionId: string) {
  const key = `pulse.rest.${sessionId}`;
  const [rest, setRestState] = useState<Rest | null>(null);
  useEffect(() => {
    const saved = readStored<Rest>(key);
    if (saved && typeof saved.startedAt === "number" && typeof saved.durationSec === "number") setRestState(saved); // eslint-disable-line react-hooks/set-state-in-effect -- restore after hydration
  }, [key]);
  const set = (next: Rest | null) => {
    setRestState(next);
    writeStored(key, next);
  };
  return { rest, start: (durationSec: number) => set({ startedAt: Date.now(), durationSec }), adjust: (deltaSec: number) => rest && set({ ...rest, durationSec: Math.max(15, rest.durationSec + deltaSec) }), clear: () => set(null) };
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s % 60)).padStart(2, "0")}`;

export function RestTimer({ rest, onAdjust, onClear }: { rest: Rest; onAdjust: (d: number) => void; onClear: () => void }) {
  const now = useSecondClock();
  const fired = useRef<number | null>(null);
  const elapsed = now ? Math.floor((now - rest.startedAt) / 1000) : 0;
  const remaining = rest.durationSec - elapsed;
  const over = now > 0 && remaining <= 0;

  useEffect(() => {
    if (over && fired.current !== rest.startedAt) {
      fired.current = rest.startedAt;
      cue("done");
    }
  }, [over, rest.startedAt]);

  const pct = Math.min(100, Math.max(0, (elapsed / rest.durationSec) * 100));
  const [announce, setAnnounce] = useState("");
  useEffect(() => {
    if (over) setAnnounce("Rest over"); // eslint-disable-line react-hooks/set-state-in-effect -- announce once for assistive tech
  }, [over]);

  return (
    <div role="timer" aria-label="Rest timer" className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+4rem)] z-30 mx-auto w-full max-w-[1200px] px-4 md:bottom-4 lg:px-6">
      <div className="rounded-[12px] border border-border bg-card p-3 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="min-w-[88px]">
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{over ? "Rest over" : "Rest"}</p>
            <p className="font-display text-[28px] leading-none tabular-nums">{over ? "Go" : mmss(Math.max(0, remaining))}</p>
          </div>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center gap-1">
            <Button variant="secondary" size="icon" aria-label="15 seconds less" className="size-11" onClick={() => onAdjust(-15)}><Minus aria-hidden className="size-4" /></Button>
            <Button variant="secondary" size="icon" aria-label="15 seconds more" className="size-11" onClick={() => onAdjust(15)}><Plus aria-hidden className="size-4" /></Button>
            <Button variant="ghost" className="min-h-11" icon={<SkipForward aria-hidden className="size-4" />} onClick={onClear}>Skip</Button>
          </div>
        </div>
        <span className="sr-only" aria-live="polite">{announce}</span>
      </div>
    </div>
  );
}
