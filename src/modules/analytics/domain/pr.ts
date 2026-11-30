import { formatPace } from "@/modules/training/domain/run";

export type PrRecord = {
  id: string;
  exercise: string;
  type: string;
  qualifier: string;
  value: number;
  unit: string;
  achievedAt: string;
};

export type PrItem = PrRecord & { date: string; text: string };

const trim = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));

/** "Bench press: est. 1RM 62.5 kg" */
export function describePr(pr: Pick<PrRecord, "exercise" | "type" | "qualifier" | "value" | "unit">): string {
  const v = trim(pr.value);
  switch (pr.type) {
    case "est_1rm":
      return `${pr.exercise}: est. 1RM ${v} ${pr.unit}`;
    case "max_weight":
      return `${pr.exercise}: heaviest set ${v} ${pr.unit}`;
    case "max_reps":
      return `${pr.exercise}: ${v} reps${pr.qualifier ? ` (${pr.qualifier.replace("reps@", "at ")})` : ""}`;
    case "max_duration":
      return `${pr.exercise}: ${v} s hold`;
    case "max_volume_session":
      return `${pr.exercise}: session volume ${v} ${pr.unit}`;
    case "fastest_pace":
      return `${pr.exercise}: fastest pace ${formatPace(pr.value)} /km`;
    default:
      return `${pr.exercise}: ${v} ${pr.unit}`;
  }
}

/** Records newest first, with a readable line. `dateOf` turns an instant into the user's local date. */
export function prTimeline(prs: ReadonlyArray<PrRecord>, dateOf: (iso: string) => string, limit = 20): PrItem[] {
  return [...prs]
    .sort((a, b) => (a.achievedAt < b.achievedAt ? 1 : a.achievedAt > b.achievedAt ? -1 : 0))
    .slice(0, limit)
    .map((p) => ({ ...p, date: dateOf(p.achievedAt), text: describePr(p) }));
}
