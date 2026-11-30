"use client";

import { durationLabel, elapsedMs, formatElapsed, type ActivityView } from "./activity-model";
import { useSecondClock } from "./use-clock";

/**
 * Elapsed time from wall-clock timestamps (never accumulated ticks, so it cannot drift).
 * The ticking digits are `aria-live="off"`; a visually hidden sentence changes once a minute.
 */
export function LiveTimer({ activity, className = "" }: { activity: ActivityView; className?: string }) {
  const nowMs = useSecondClock();
  const ms = nowMs === 0 ? null : elapsedMs(activity, nowMs);
  const minutes = ms === null ? null : Math.floor(ms / 60_000);
  return (
    <>
      <span
        aria-live="off"
        aria-hidden="true"
        className={`font-display tabular-nums ${activity.status === "paused" ? "text-muted-foreground" : ""} ${className}`}
      >
        {ms === null ? "–:––:––" : formatElapsed(ms)}
      </span>
      <span className="sr-only">
        {minutes === null
          ? "Elapsed time loading"
          : `${activity.title}: ${durationLabel(minutes)} elapsed${activity.status === "paused" ? ", paused" : ""}`}
      </span>
    </>
  );
}
