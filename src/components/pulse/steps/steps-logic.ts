import type { StepDay } from "@/modules/steps";
import { dayMonth, formatCount, shortDate } from "../me/date-label";

// Pure view logic for the Steps screen.

export type StepsPoint = {
  date: string;
  tick: string;
  full: string;
  /** null = nothing logged (a gap, never zero). */
  steps: number | null;
  atTarget: boolean;
};

export function stepsPoints(days: readonly StepDay[], target: number | null): StepsPoint[] {
  return days.map((d) => ({
    date: d.date,
    tick: dayMonth(d.date),
    full: shortDate(d.date),
    steps: d.steps,
    atTarget: target != null && d.steps !== null && d.steps >= target,
  }));
}

/** Whole percent of target reached, capped at 100; null without a target or a value. */
export function targetPct(steps: number | null, target: number | null): number | null {
  if (steps === null || target == null || target <= 0) return null;
  return Math.min(100, Math.round((steps / target) * 100));
}

export function averageLine(avg: number | null, daysLogged: number): string {
  if (avg === null) return "No days logged yet";
  return `${formatCount(avg)} steps on average · ${daysLogged} ${daysLogged === 1 ? "day" : "days"} logged`;
}

export function daysAtTargetLine(daysAtTarget: number | null, daysLogged: number): string | null {
  if (daysAtTarget === null) return null;
  return `${daysAtTarget} of ${daysLogged} logged ${daysLogged === 1 ? "day" : "days"}`;
}
