export type PeriodFacts = {
  completed: number;
  planned: number;
  gymSessions: number;
  runSessions: number;
  proteinAvgG: number | null;
  /** Vacation days in the period (not counted in the numbers above). */
  vacationDays?: number;
};

/** "18 of 22 planned activities · 3 gym · 2 runs · protein avg 128 g". Parts with nothing to say are left out. */
export function periodSentence(f: PeriodFacts): string {
  const parts: string[] = [];
  if (f.planned > 0) parts.push(`${f.completed} of ${f.planned} planned activities`);
  if (f.gymSessions > 0) parts.push(`${f.gymSessions} gym`);
  if (f.runSessions > 0) parts.push(f.runSessions === 1 ? "1 run" : `${f.runSessions} runs`);
  if (f.proteinAvgG !== null) parts.push(`protein avg ${Math.round(f.proteinAvgG)} g`);
  if (f.vacationDays && f.vacationDays > 0) parts.push(`${f.vacationDays} vacation ${f.vacationDays === 1 ? "day" : "days"}`);
  return parts.length > 0 ? parts.join(" · ") : "Nothing logged in this period yet.";
}
