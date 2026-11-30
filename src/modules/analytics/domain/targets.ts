// Targets that applied on a given date (TargetHistory snapshots, falling back to the current settings).

export const TARGET_FIELDS = [
  "kcalTarget", "proteinMinG", "proteinMaxG", "fatMinG", "fatMaxG", "fibreTargetG", "waterTargetMl",
  "stepsTarget", "sleepTargetMinMin", "sleepTargetMaxMin",
] as const;
export type TargetField = (typeof TARGET_FIELDS)[number];
export type TargetSnapshot = Record<TargetField, number | null>;
export type TargetHistoryRow = { effectiveFrom: string; snapshot: Partial<Record<TargetField, number | null>> };

export const EMPTY_TARGETS: TargetSnapshot = Object.fromEntries(TARGET_FIELDS.map((k) => [k, null])) as TargetSnapshot;

function normalise(snapshot: Partial<Record<TargetField, number | null>>): TargetSnapshot {
  return Object.fromEntries(
    TARGET_FIELDS.map((k) => [k, typeof snapshot[k] === "number" ? (snapshot[k] as number) : null]),
  ) as TargetSnapshot;
}

/**
 * Builds a lookup date -> targets. The latest history row at or before the date applies; a date before the
 * first row uses that first row (the earliest known intent); with no history the current settings apply.
 */
export function targetsTimeline(history: ReadonlyArray<TargetHistoryRow>, current: TargetSnapshot): (date: string) => TargetSnapshot {
  const sorted = [...history].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? -1 : 1));
  const normalised = sorted.map((h) => ({ from: h.effectiveFrom, snap: normalise(h.snapshot) }));
  return (date) => {
    if (normalised.length === 0) return current;
    let pick = normalised[0]!;
    for (const h of normalised) if (h.from <= date) pick = h;
    return pick.snap;
  };
}
