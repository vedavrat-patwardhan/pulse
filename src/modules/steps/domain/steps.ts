// Pure steps rules.

export type StepRow = { source: string; steps: number };

export const MANUAL_SOURCE = "manual";

/** A device or import source beats manual entry; among devices the highest count wins. */
export function preferredSteps(rows: ReadonlyArray<StepRow>): StepRow | null {
  if (rows.length === 0) return null;
  const device = rows.filter((r) => r.source !== MANUAL_SOURCE);
  const pool = device.length > 0 ? device : rows;
  return pool.reduce((best, r) => (r.steps > best.steps ? r : best));
}

/** Average over days that have a value. Missing days are ignored, never counted as zero. */
export function averageSteps(days: ReadonlyArray<{ steps: number | null }>): { avg: number | null; count: number } {
  const present = days.filter((d): d is { steps: number } => d.steps !== null);
  if (present.length === 0) return { avg: null, count: 0 };
  return { avg: Math.round(present.reduce((s, d) => s + d.steps, 0) / present.length), count: present.length };
}

/** Days (with data) at or above target. */
export function daysAtTarget(days: ReadonlyArray<{ steps: number | null }>, target: number | null): number | null {
  if (target == null) return null;
  return days.filter((d) => d.steps !== null && d.steps >= target).length;
}
