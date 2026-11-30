import { estimate1RM } from "@/modules/training/domain/strength";
import { isoWeekStart } from "./dates";

export type SetRecord = { date: string; exerciseId: string; exercise: string; weightKg: number; reps: number };
export type LiftPoint = { weekStart: string; e1rm: number };
export type LiftProgression = { exerciseId: string; exercise: string; sets: number; points: LiftPoint[] };

/** Best estimated 1RM (Epley, 1-12 reps) per exercise per ISO week. Sets with no usable estimate are skipped. */
export function strengthProgression(sets: ReadonlyArray<SetRecord>): LiftProgression[] {
  const lifts = new Map<string, { exercise: string; sets: number; weeks: Map<string, number> }>();
  for (const s of sets) {
    const e = estimate1RM(s.weightKg, s.reps);
    if (e === null) continue;
    const lift = lifts.get(s.exerciseId) ?? { exercise: s.exercise, sets: 0, weeks: new Map() };
    lift.sets += 1;
    const w = isoWeekStart(s.date);
    lift.weeks.set(w, Math.max(lift.weeks.get(w) ?? 0, e));
    lifts.set(s.exerciseId, lift);
  }
  return [...lifts.entries()].map(([exerciseId, l]) => ({
    exerciseId,
    exercise: l.exercise,
    sets: l.sets,
    points: [...l.weeks.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([weekStart, e1rm]) => ({ weekStart, e1rm })),
  }));
}

/** The lifts trained most (by usable sets), most-trained first. */
export function mainLifts(progressions: ReadonlyArray<LiftProgression>, limit = 4): LiftProgression[] {
  return [...progressions].sort((a, b) => b.sets - a.sets || a.exercise.localeCompare(b.exercise)).slice(0, limit);
}

/** Best estimated 1RM per exercise over a set list (one period). */
export function bestE1rmByExercise(sets: ReadonlyArray<SetRecord>): Map<string, { exercise: string; best: number }> {
  const out = new Map<string, { exercise: string; best: number }>();
  for (const s of sets) {
    const e = estimate1RM(s.weightKg, s.reps);
    if (e === null) continue;
    const cur = out.get(s.exerciseId);
    if (!cur || e > cur.best) out.set(s.exerciseId, { exercise: s.exercise, best: e });
  }
  return out;
}
