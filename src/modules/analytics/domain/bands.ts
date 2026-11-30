// Target bands and hit rates (protein, kcal, sleep, water, steps).

export type Band = { min: number | null; max: number | null };
export type BandPosition = "below" | "within" | "above";

/** Where a value sits against a band; null without a value or without any bound. */
export function bandPosition(value: number | null, band: Band | null): BandPosition | null {
  if (value === null || !band || (band.min === null && band.max === null)) return null;
  if (band.min !== null && value < band.min) return "below";
  if (band.max !== null && value > band.max) return "above";
  return "within";
}

export type HitRate = {
  /** Days inside the band. */
  hit: number;
  below: number;
  above: number;
  /** Days with data that had a band to compare with. */
  of: number;
  /** Days with data but no target set. */
  noTarget: number;
};

/** Counts days within / below / above their band. `bandOn` lets the target differ by date (target history). */
export function hitRate(
  days: ReadonlyArray<{ date: string; value: number | null }>,
  bandOn: (date: string) => Band | null,
  /** Vacation days are inactive, not missed: they never count towards a rate. */
  vacationDates?: ReadonlySet<string>,
): HitRate {
  const out: HitRate = { hit: 0, below: 0, above: 0, of: 0, noTarget: 0 };
  for (const d of days) {
    if (d.value === null || vacationDates?.has(d.date)) continue;
    const pos = bandPosition(d.value, bandOn(d.date));
    if (pos === null) {
      out.noTarget += 1;
      continue;
    }
    out.of += 1;
    if (pos === "within") out.hit += 1;
    else if (pos === "below") out.below += 1;
    else out.above += 1;
  }
  return out;
}

/** kcal "on target" means within this fraction either side of the target. */
export const KCAL_BAND_PCT = 0.1;

export function kcalBand(target: number | null): Band | null {
  if (target === null) return null;
  return { min: Math.round(target * (1 - KCAL_BAND_PCT)), max: Math.round(target * (1 + KCAL_BAND_PCT)) };
}

/** A single "at least" target (water, steps, fibre) as a band. */
export function atLeast(target: number | null): Band | null {
  return target === null ? null : { min: target, max: null };
}
