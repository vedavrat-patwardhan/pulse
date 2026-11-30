"use client";

import { NumberRoll } from "@/components/number-roll";
import { durationLabel, elapsedMs, type ActivityView } from "./activity-model";
import { useSecondClock } from "./use-clock";

/**
 * Elapsed time from wall-clock timestamps (never accumulated ticks, so it cannot drift).
 * Hours and minutes roll (odometer-style) when they change; seconds tick in place, since a
 * column rolling every second would be restless. The ticking digits are `aria-hidden`; a
 * visually hidden sentence changes once a minute.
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
        {ms === null ? (
          "–:––:––"
        ) : (
          <Digits ms={ms} />
        )}
      </span>
      <span className="sr-only">
        {minutes === null
          ? "Elapsed time loading"
          : `${activity.title}: ${durationLabel(minutes)} elapsed${activity.status === "paused" ? ", paused" : ""}`}
      </span>
    </>
  );
}

function Digits({ ms }: { ms: number }) {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return (
    <span className="inline-flex items-baseline">
      <NumberRoll value={h} locales="en-GB" duration={400} />
      :
      <NumberRoll value={m} locales="en-GB" format={{ minimumIntegerDigits: 2 }} duration={400} />
      :{sec}
    </span>
  );
}
