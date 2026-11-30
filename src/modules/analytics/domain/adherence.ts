// Routine adherence from DailySummary counts.
//
// Rule: plannedCount counts the activities that could be done that day (optional ones count only once they
// were started, completed or skipped; the "work" background block never counts). A day with plannedCount 0
// has nothing countable, so it is excluded from adherence rather than scored 0%. Today is excluded too: it is
// not over yet, so its unfinished activities are not misses. Vacation days are inactive, not missed: they are
// excluded the same way (pass `vacationDates`).

export type PlanDay = { date: string; planned: number | null; completed: number | null; skipped?: number | null };

export type Adherence = {
  planned: number;
  completed: number;
  skipped: number;
  /** completed / planned, whole percent; null when nothing was countable. */
  pct: number | null;
  daysCounted: number;
};

export function adherence(days: ReadonlyArray<PlanDay>, today: string, vacationDates?: ReadonlySet<string>): Adherence {
  let planned = 0;
  let completed = 0;
  let skipped = 0;
  let daysCounted = 0;
  for (const d of days) {
    if (d.date >= today || vacationDates?.has(d.date) || !d.planned || d.planned <= 0) continue;
    planned += d.planned;
    completed += Math.min(d.completed ?? 0, d.planned);
    skipped += d.skipped ?? 0;
    daysCounted += 1;
  }
  return { planned, completed, skipped, pct: planned > 0 ? Math.round((completed / planned) * 100) : null, daysCounted };
}

export type HeatmapPoint = { date: string; value: number };

/**
 * One point per countable day: the percent of its activities completed. Days with no plan, vacation days and today are left
 * out. (The heatmap widget draws absent days as blank, the same as 0%; a note under the chart says so.)
 */
export function heatmapData(days: ReadonlyArray<PlanDay>, today: string, vacationDates?: ReadonlySet<string>): HeatmapPoint[] {
  return days
    .filter((d) => d.date < today && !vacationDates?.has(d.date) && d.planned && d.planned > 0)
    .map((d) => ({ date: d.date, value: Math.round((Math.min(d.completed ?? 0, d.planned ?? 0) / (d.planned ?? 1)) * 100) }));
}
