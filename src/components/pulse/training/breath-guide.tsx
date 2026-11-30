"use client";

import { useEffect, useRef } from "react";
import { useMediaQuery, useSecondClock } from "../today/use-clock";

/**
 * A circle that expands on the in-breath and contracts on the out-breath, kept in step with the
 * wall clock. With reduced motion it falls back to the text cue alone. There are no holds.
 */
export function BreathGuide({ inSec, outSec, startedAt, paused }: { inSec: number; outSec: number; startedAt: number; paused: boolean }) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const now = useSecondClock();
  const ref = useRef<HTMLDivElement>(null);
  const cycle = inSec + outSec;

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || paused || typeof el.animate !== "function") return;
    const into = (((Date.now() - startedAt) / 1000) % cycle + cycle) % cycle;
    const anim = el.animate(
      [
        { transform: "scale(0.55)", easing: "ease-in-out" },
        { transform: "scale(1)", offset: inSec / cycle, easing: "ease-in-out" },
        { transform: "scale(0.55)" },
      ],
      { duration: cycle * 1000, iterations: Infinity, delay: -into * 1000 },
    );
    return () => anim.cancel();
  }, [reduced, paused, startedAt, cycle, inSec]);

  const into = now ? (((now - startedAt) / 1000) % cycle + cycle) % cycle : 0;
  const breathingIn = into < inSec;
  const left = Math.ceil(breathingIn ? inSec - into : cycle - into);

  return (
    <div className="flex flex-col items-center gap-4" aria-label="Breathing guide">
      {!reduced && (
        <div className="flex size-48 items-center justify-center" aria-hidden="true">
          <div ref={ref} className="size-48 rounded-full bg-primary/15 ring-2 ring-primary/40" style={{ transform: "scale(0.55)" }} />
        </div>
      )}
      <p className="font-display text-[32px] leading-none" aria-live="off">
        {paused ? "Paused" : breathingIn ? "Breathe in" : "Breathe out"}
        {!paused && <span className="ml-2 tabular-nums text-muted-foreground">{left}</span>}
      </p>
      <p className="text-[13px] text-muted-foreground">In through the nose for {inSec} seconds, out slowly for {outSec}. No holds.</p>
    </div>
  );
}
