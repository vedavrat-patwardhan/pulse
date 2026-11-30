import { pace } from "@/modules/training/domain/run";
import { isoWeekLabel, isoWeekStart, weekStartsBetween } from "./dates";

export type RunRecord = { date: string; distanceM: number | null; durationSec: number | null };

export type RunTotals = {
  runs: number;
  /** Sums over runs that recorded the field; null when none did (not 0). */
  distanceM: number | null;
  durationSec: number | null;
  /** Average pace over runs that recorded both distance and time. */
  paceSecPerKm: number | null;
};

export function runTotals(runs: ReadonlyArray<RunRecord>): RunTotals {
  const withDist = runs.filter((r) => r.distanceM !== null && r.distanceM > 0);
  const withDur = runs.filter((r) => r.durationSec !== null && r.durationSec > 0);
  const both = runs.filter((r) => r.distanceM && r.durationSec && r.distanceM > 0 && r.durationSec > 0);
  const p = pace(
    both.reduce((s, r) => s + (r.distanceM ?? 0), 0),
    both.reduce((s, r) => s + (r.durationSec ?? 0), 0),
  );
  return {
    runs: runs.length,
    distanceM: withDist.length ? withDist.reduce((s, r) => s + (r.distanceM ?? 0), 0) : null,
    durationSec: withDur.length ? withDur.reduce((s, r) => s + (r.durationSec ?? 0), 0) : null,
    paceSecPerKm: p?.secPerKm ?? null,
  };
}

export type RunWeek = RunTotals & { weekStart: string; label: string };

/** Running volume and average pace per ISO week overlapping from..to. Weeks with no runs have runs: 0 and null totals. */
export function runWeekly(runs: ReadonlyArray<RunRecord>, from: string, to: string): RunWeek[] {
  const byWeek = new Map<string, RunRecord[]>();
  for (const r of runs) {
    if (r.date < from || r.date > to) continue;
    const w = isoWeekStart(r.date);
    byWeek.set(w, [...(byWeek.get(w) ?? []), r]);
  }
  return weekStartsBetween(from, to).map((weekStart) => ({
    weekStart,
    label: isoWeekLabel(weekStart),
    ...runTotals(byWeek.get(weekStart) ?? []),
  }));
}
