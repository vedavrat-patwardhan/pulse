// Pure strength rules: estimated 1RM, volume, personal records and double progression.

export type SetLike = {
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  rpe?: number | null;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Epley estimate. Only meaningful for 1-12 reps at a positive load; otherwise null. */
export function estimate1RM(weightKg: number | null, reps: number | null): number | null {
  if (weightKg == null || reps == null) return null;
  if (!(weightKg > 0) || !Number.isInteger(reps) || reps < 1 || reps > 12) return null;
  if (reps === 1) return round1(weightKg);
  return round1(weightKg * (1 + reps / 30));
}

/** kg x reps, or null when either is missing (bodyweight sets carry no load volume). */
export function setVolume(set: Pick<SetLike, "weightKg" | "reps">): number | null {
  if (set.weightKg == null || set.reps == null) return null;
  return round1(set.weightKg * set.reps);
}

/** Total load volume; null when no set has a load. */
export function sessionVolume(sets: readonly Pick<SetLike, "weightKg" | "reps">[]): number | null {
  let total = 0;
  let any = false;
  for (const s of sets) {
    const v = setVolume(s);
    if (v == null) continue;
    total += v;
    any = true;
  }
  return any ? round1(total) : null;
}

export type PrType = "max_weight" | "est_1rm" | "max_reps" | "max_duration";
export type PersonalRecordHit = {
  type: PrType;
  /** "" except max_reps ("reps@20kg" / "reps@bw"). */
  qualifier: string;
  value: number;
  unit: string;
  /** The previous best, or null when this is the first time (a baseline, not a celebration). */
  previous: number | null;
};

export const repsQualifier = (weightKg: number | null): string =>
  weightKg != null && weightKg > 0 ? `reps@${round1(weightKg)}kg` : "reps@bw";

/**
 * Which records `newSet` beats against prior working sets of the same exercise.
 * Callers pass working sets only (no warm-ups).
 */
export function detectPRs(history: readonly SetLike[], newSet: SetLike): PersonalRecordHit[] {
  const hits: PersonalRecordHit[] = [];
  const w = newSet.weightKg != null && newSet.weightKg > 0 ? newSet.weightKg : null;
  const reps = newSet.reps != null && newSet.reps > 0 ? newSet.reps : null;

  if (w != null && reps != null) {
    const prev = history.reduce<number | null>(
      (m, s) => (s.weightKg != null && s.reps && s.reps > 0 ? Math.max(m ?? 0, s.weightKg) : m),
      null,
    );
    if (prev == null || w > prev) hits.push({ type: "max_weight", qualifier: "", value: w, unit: "kg", previous: prev });

    const est = estimate1RM(w, reps);
    if (est != null) {
      const prevEst = history.reduce<number | null>((m, s) => {
        const e = estimate1RM(s.weightKg, s.reps);
        return e == null ? m : Math.max(m ?? 0, e);
      }, null);
      if (prevEst == null || est > prevEst) hits.push({ type: "est_1rm", qualifier: "", value: est, unit: "kg", previous: prevEst });
    }
  }

  if (reps != null) {
    const q = repsQualifier(w);
    const same = history.filter((s) => s.reps && s.reps > 0 && repsQualifier(s.weightKg) === q);
    const prev = same.length ? Math.max(...same.map((s) => s.reps as number)) : null;
    if (prev == null || reps > prev) hits.push({ type: "max_reps", qualifier: q, value: reps, unit: "reps", previous: prev });
  }

  const dur = newSet.durationSec != null && newSet.durationSec > 0 ? newSet.durationSec : null;
  if (dur != null && reps == null) {
    const durs = history.map((s) => s.durationSec).filter((d): d is number => d != null && d > 0);
    const prev = durs.length ? Math.max(...durs) : null;
    if (prev == null || dur > prev) hits.push({ type: "max_duration", qualifier: "", value: dur, unit: "sec", previous: prev });
  }
  return hits;
}

export type ProgressionRule = {
  type: "double_progression";
  incrementKg: number;
  maxRpe: number;
  /** Sensible ceiling for the load (for example the heaviest dumbbell available). */
  maxWeightKg?: number;
};

export type ProgressionTarget = {
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSec?: number | null;
};

export type ProgressionSuggestion = {
  kind: "none" | "increase_weight" | "add_rep" | "increase_time" | "hold";
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
  text: string;
};

const NONE: ProgressionSuggestion = { kind: "none", weightKg: null, reps: null, durationSec: null, text: "" };
const kg = (n: number) => `${Number.isInteger(n) ? n : round1(n)} kg`;

/** Double progression: fill the rep range at a comfortable effort, then add load. */
export function suggestProgression(
  lastSets: readonly SetLike[],
  target: ProgressionTarget,
  rule: ProgressionRule | null,
): ProgressionSuggestion {
  const sets = lastSets.filter((s) => s.reps != null || s.durationSec != null);
  if (sets.length === 0) return NONE;
  const maxRpe = rule?.maxRpe ?? 8;
  const effortOk = sets.every((s) => s.rpe == null || s.rpe <= maxRpe);
  const allSets = sets.length >= Math.max(1, target.sets);

  // Timed holds (planks, carries).
  if (target.durationSec && sets.every((s) => s.reps == null)) {
    const hit = allSets && sets.every((s) => (s.durationSec ?? 0) >= (target.durationSec as number));
    if (hit && effortOk) {
      const next = (target.durationSec as number) + 5;
      return { kind: "increase_time", weightKg: null, reps: null, durationSec: next, text: `All holds reached ${target.durationSec}s. Try ${next}s next time.` };
    }
    return { kind: "hold", weightKg: null, reps: null, durationSec: target.durationSec, text: `Aim for ${target.durationSec}s on every set.` };
  }

  const repsMax = target.repsMax ?? target.repsMin;
  if (repsMax == null) return NONE;
  const hitAll = allSets && sets.every((s) => (s.reps ?? 0) >= repsMax);
  const weights = sets.map((s) => s.weightKg).filter((w): w is number => w != null && w > 0);

  // Bodyweight: progress by reps.
  if (weights.length === 0) {
    const lowest = Math.min(...sets.map((s) => s.reps ?? 0));
    if (hitAll && effortOk) {
      return { kind: "add_rep", weightKg: null, reps: repsMax + 1, durationSec: null, text: `All sets hit ${repsMax}. Try ${repsMax + 1} reps, or a harder variation.` };
    }
    const next = Math.min(lowest + 1, repsMax);
    return { kind: "add_rep", weightKg: null, reps: next, durationSec: null, text: `Aim for ${next} reps on every set.` };
  }

  const weight = Math.max(...weights);
  if (hitAll && effortOk && rule) {
    const next = round1(weight + rule.incrementKg);
    if (rule.maxWeightKg != null && next > rule.maxWeightKg) {
      return { kind: "hold", weightKg: weight, reps: repsMax, durationSec: null, text: `At ${kg(weight)}, your usual ceiling. Slow the lowering phase or add a set instead.` };
    }
    return { kind: "increase_weight", weightKg: next, reps: target.repsMin, durationSec: null, text: `All sets hit ${repsMax} at RPE ${maxRpe} or easier. Try ${kg(next)} next time.` };
  }
  if (hitAll && !effortOk) {
    return { kind: "hold", weightKg: weight, reps: repsMax, durationSec: null, text: `Reps are there, but effort was above RPE ${maxRpe}. Repeat ${kg(weight)} and aim for an easier finish.` };
  }
  const lowest = Math.min(...sets.map((s) => s.reps ?? 0));
  const next = Math.min(lowest + 1, repsMax);
  return { kind: "add_rep", weightKg: weight, reps: next, durationSec: null, text: `Stay at ${kg(weight)} and aim for ${next} reps on every set.` };
}
