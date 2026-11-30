import { describeConsistency, formatDuration } from "@/modules/sleep/domain/sleep";
import { MAX_WEEKLY_RUN_INCREASE, formatPace } from "@/modules/training/domain/run";
import type { CountStat, MeasurementChange, PeriodStats } from "./stats";

// Rule-based report statements. Factual sentences only: no diagnoses, no causes, no praise.
// A statement is "improving" or "needs attention" only when a rule below fires; everything else is neutral overview.

export type Statement = { id: string; text: string };

export type ReportStatements = {
  improving: Statement[];
  needsAttention: Statement[];
  /** Neutral facts, in a fixed order. */
  overview: Statement[];
  notEnoughData: Statement[];
};

export type ReportKind = "week" | "month";

/** Days with data a metric needs before the report will say anything about it. */
export const MIN_DAYS: Record<ReportKind, number> = { week: 3, month: 10 };
/** A change in the share of days meeting a target below this is "about the same". */
export const RATE_CHANGE = 0.1;
export const ADHERENCE_CHANGE_PTS = 5;
export const LIFT_DROP_PCT = 5;
export const SLEEP_REGULARITY_CHANGE_MIN = 15;
export const RECOVERY_CHANGE = 0.3;
export const PACE_GAIN_SEC = 10;
export const PAIN_PROFESSIONAL_INTENSITY = 7;
export const PAIN_REPEAT_DAYS = 3;

const r1 = (n: number) => Math.round(n * 10) / 10;
const km = (m: number) => `${r1(m / 1000)} km`;
const pct = (n: number) => `${Math.round(n)}%`;
const rate = (c: { met: number; of: number }) => c.met / c.of;

type Out = ReportStatements;
const push = (list: Statement[], id: string, text: string) => list.push({ id, text });

/** "up from 2" / "down from 5" / "the same as last time", with a denominator only when the periods differ in length. */
function versus(cur: { met: number; of: number }, prev: { met: number; of: number }): string {
  const was = prev.of === cur.of ? `${prev.met}` : `${prev.met} of ${prev.of}`;
  if (prev.met === cur.met && prev.of === cur.of) return `, same as before (${was})`;
  return `, ${rate(cur) > rate(prev) ? "up" : "down"} from ${was}`;
}

/**
 * Days-meeting-a-target metrics. Needs MIN_DAYS of data this period; compares the share of days with the previous
 * period when that also has enough data. Falls under "needs attention" when the share dropped, or sits below half
 * with nothing to compare against.
 */
function countRule(
  out: Out,
  o: { id: string; label: string; unitOfDays: string; cur: CountStat; prev: CountStat | null; hasData: boolean; minDays: number; noTarget: string },
) {
  if (o.cur === null) {
    if (o.hasData) push(out.notEnoughData, `${o.id}-target`, o.noTarget);
    return;
  }
  if (o.cur.of < o.minDays) {
    push(out.notEnoughData, o.id, `${o.label}: only ${o.cur.of} ${o.cur.of === 1 ? "day" : "days"} with data, not enough to report on.`);
    return;
  }
  const comparable = o.prev !== null && o.prev.of >= o.minDays ? o.prev : null;
  const text = `${o.label} ${o.cur.met} of ${o.cur.of} ${o.unitOfDays}${comparable ? versus(o.cur, comparable) : ""}.`;
  const delta = comparable ? rate(o.cur) - rate(comparable) : 0;
  if (comparable && delta >= RATE_CHANGE) push(out.improving, o.id, text);
  else if (comparable && delta <= -RATE_CHANGE) push(out.needsAttention, o.id, text);
  else if (rate(o.cur) < 0.5) push(out.needsAttention, o.id, text);
  else push(out.overview, o.id, text);
}

export function buildStatements(
  cur: PeriodStats,
  prev: PeriodStats | null,
  kind: ReportKind,
  measurementChanges: ReadonlyArray<MeasurementChange> = [],
): ReportStatements {
  const out: Out = { improving: [], needsAttention: [], overview: [], notEnoughData: [] };
  const minDays = MIN_DAYS[kind];
  const periodWord = kind === "week" ? "last week" : "last month";

  // Vacation days are inactive: say so first, so the rates below read correctly.
  if (cur.vacationDays > 0) {
    push(out.overview, "vacation", `You were on vacation for ${cur.vacationDays} ${cur.vacationDays === 1 ? "day" : "days"}; ${cur.vacationDays === 1 ? "it's" : "they're"} not counted.`);
  }

  // Routine adherence
  if (cur.adherence.planned === 0) {
    push(out.notEnoughData, "adherence", "No planned activities to measure adherence against.");
  } else if (cur.adherence.daysCounted < Math.min(minDays, cur.days - cur.vacationDays)) {
    push(out.notEnoughData, "adherence", `Routine adherence: only ${cur.adherence.daysCounted} completed ${cur.adherence.daysCounted === 1 ? "day" : "days"} with a plan so far.`);
  } else {
    const a = cur.adherence;
    const p = prev && prev.adherence.pct !== null && prev.adherence.daysCounted >= Math.min(minDays, prev.days - prev.vacationDays) ? prev.adherence.pct : null;
    const text = `Completed ${a.completed} of ${a.planned} planned activities (${pct(a.pct as number)})${p !== null ? `, ${(a.pct as number) > p ? "up" : (a.pct as number) < p ? "down" : "level"} from ${pct(p)}` : ""}.`;
    const d = p === null ? 0 : (a.pct as number) - p;
    if (d >= ADHERENCE_CHANGE_PTS) push(out.improving, "adherence", text);
    else if (d <= -ADHERENCE_CHANGE_PTS || (a.pct as number) < 50) push(out.needsAttention, "adherence", text);
    else push(out.overview, "adherence", text);
  }

  // Workout consistency
  if (cur.workouts.planned > 0) {
    const w = cur.workouts;
    const share = w.completed / w.planned;
    const pw = prev && prev.workouts.planned > 0 ? prev.workouts : null;
    const text = `Completed ${w.completed} of ${w.planned} planned workouts${pw ? ` (${periodWord}: ${pw.completed} of ${pw.planned})` : ""}.`;
    const d = pw ? share - pw.completed / pw.planned : 0;
    if (pw && d >= 0.1) push(out.improving, "workouts", text);
    else if ((pw && d <= -0.1) || share < 0.5) push(out.needsAttention, "workouts", text);
    else push(out.overview, "workouts", text);
  }

  // Running volume
  const run = cur.run;
  if (run.runs > 0) {
    const bits = [`${run.runs} ${run.runs === 1 ? "run" : "runs"}`];
    if (run.distanceM !== null) bits.push(km(run.distanceM));
    if (run.paceSecPerKm !== null) bits.push(`average pace ${formatPace(run.paceSecPerKm)} /km`);
    push(out.overview, "run", `Running: ${bits.join(", ")}.`);

    const pr = prev?.run;
    if (kind === "week" && pr && pr.distanceM && run.distanceM !== null) {
      const growth = run.distanceM / pr.distanceM - 1;
      if (growth > MAX_WEEKLY_RUN_INCREASE) {
        push(out.needsAttention, "run-increase", `Run distance rose ${pct(growth * 100)} on ${periodWord} (${km(pr.distanceM)} to ${km(run.distanceM)}). The plan's guideline is no more than ${pct(MAX_WEEKLY_RUN_INCREASE * 100)} a week.`);
      } else if (growth > 0.02) {
        push(out.improving, "run-distance", `Run distance ${km(run.distanceM)}, up from ${km(pr.distanceM)}.`);
      }
    } else if (kind === "month" && pr?.distanceM && run.distanceM !== null && run.distanceM > pr.distanceM * 1.02) {
      push(out.improving, "run-distance", `Run distance ${km(run.distanceM)}, up from ${km(pr.distanceM)}.`);
    }
    if (pr?.paceSecPerKm != null && run.paceSecPerKm !== null && pr.paceSecPerKm - run.paceSecPerKm >= PACE_GAIN_SEC) {
      push(out.improving, "run-pace", `Average run pace ${formatPace(run.paceSecPerKm)} /km, faster than ${formatPace(pr.paceSecPerKm)} /km.`);
    }
  }

  // Strength progression: best estimated 1RM per lift
  for (const lift of cur.lifts.slice(0, 5)) {
    const before = prev?.lifts.find((l) => l.exerciseId === lift.exerciseId);
    const id = `lift-${lift.exerciseId}`;
    if (!before) {
      push(out.overview, id, `${lift.exercise}: best est. 1RM ${r1(lift.best)} kg (nothing to compare with in ${periodWord}).`);
    } else if (lift.best > before.best) {
      push(out.improving, id, `${lift.exercise}: best est. 1RM ${r1(lift.best)} kg, up from ${r1(before.best)} kg.`);
    } else if ((before.best - lift.best) / before.best >= LIFT_DROP_PCT / 100) {
      push(out.needsAttention, id, `${lift.exercise}: best est. 1RM ${r1(lift.best)} kg, down from ${r1(before.best)} kg.`);
    } else {
      push(out.overview, id, `${lift.exercise}: best est. 1RM ${r1(lift.best)} kg, about the same as ${r1(before.best)} kg.`);
    }
  }

  // Targets met
  countRule(out, {
    id: "protein",
    label: "Protein target met",
    unitOfDays: "days",
    cur: cur.protein.inBand,
    prev: prev?.protein.inBand ?? null,
    hasData: cur.protein.days > 0,
    minDays,
    noTarget: "Set a protein target to see how often it is met.",
  });
  countRule(out, {
    id: "kcal",
    label: "Calories within 10% of target on",
    unitOfDays: "days",
    cur: cur.kcal.inBand,
    prev: prev?.kcal.inBand ?? null,
    hasData: cur.kcal.days > 0,
    minDays,
    noTarget: "Set a calorie target to see how often it is met.",
  });
  countRule(out, {
    id: "water",
    label: "Water target met",
    unitOfDays: "days",
    cur: cur.water.atTarget,
    prev: prev?.water.atTarget ?? null,
    hasData: cur.water.days > 0,
    minDays,
    noTarget: "Set a water target to see how often it is met.",
  });
  countRule(out, {
    id: "steps",
    label: "Step target met",
    unitOfDays: "days",
    cur: cur.steps.atTarget,
    prev: prev?.steps.atTarget ?? null,
    hasData: cur.steps.days > 0,
    minDays,
    noTarget: "Set a steps target to see how often it is met.",
  });

  // Sleep
  const s = cur.sleep;
  if (s.avgMin !== null && s.nights >= minDays) {
    const ps = prev && prev.sleep.avgMin !== null && prev.sleep.nights >= minDays ? prev.sleep.avgMin : null;
    const below = s.targetMinMin !== null && s.avgMin < s.targetMinMin;
    const text =
      `Sleep averaged ${formatDuration(s.avgMin)} across ${s.nights} ${s.nights === 1 ? "night" : "nights"}` +
      (below ? `, below your ${formatDuration(s.targetMinMin as number)} target minimum` : "") +
      (ps !== null ? `${below ? "; " : ", "}${s.avgMin > ps ? "up" : s.avgMin < ps ? "down" : "level"} from ${formatDuration(ps)}` : "") +
      ".";
    if (below) push(out.needsAttention, "sleep", text);
    else if (ps !== null && s.avgMin - ps >= 15) push(out.improving, "sleep", text);
    else if (ps !== null && ps - s.avgMin >= 15) push(out.needsAttention, "sleep", text);
    else push(out.overview, "sleep", text);
  } else if (s.nights > 0) {
    push(out.notEnoughData, "sleep", `Sleep: only ${s.nights} ${s.nights === 1 ? "night" : "nights"} logged, not enough to report on.`);
  }
  countRule(out, {
    id: "sleep-band",
    label: "Sleep within target range on",
    unitOfDays: "nights",
    cur: s.inBand,
    prev: prev?.sleep.inBand ?? null,
    hasData: false,
    minDays,
    noTarget: "",
  });

  // Sleep regularity
  if (s.bedtimeSdMin !== null) {
    const words = describeConsistency(s.bedtimeSdMin);
    const pb = prev?.sleep.bedtimeSdMin ?? null;
    const text = `Bedtime varied by about ${s.bedtimeSdMin} min (${words})${pb !== null ? `, ${s.bedtimeSdMin < pb ? "down" : s.bedtimeSdMin > pb ? "up" : "level"} from ${pb} min` : ""}.`;
    if (pb !== null && pb - s.bedtimeSdMin >= SLEEP_REGULARITY_CHANGE_MIN) push(out.improving, "bedtime", text);
    else if (pb !== null && s.bedtimeSdMin - pb >= SLEEP_REGULARITY_CHANGE_MIN) push(out.needsAttention, "bedtime", text);
    else push(out.overview, "bedtime", text);
  }

  // Recovery check-ins
  if (cur.recovery.avg !== null && cur.recovery.days >= Math.min(minDays, 4)) {
    const pr = prev && prev.recovery.avg !== null && prev.recovery.days >= Math.min(minDays, 4) ? prev.recovery.avg : null;
    const text = `Check-in recovery score ${r1(cur.recovery.avg)} of 5 across ${cur.recovery.days} check-ins${pr !== null ? `, ${cur.recovery.avg > pr ? "up" : cur.recovery.avg < pr ? "down" : "level"} from ${r1(pr)}` : ""}.`;
    if (pr !== null && cur.recovery.avg - pr >= RECOVERY_CHANGE) push(out.improving, "recovery", text);
    else if (pr !== null && pr - cur.recovery.avg >= RECOVERY_CHANGE) push(out.needsAttention, "recovery", text);
    else push(out.overview, "recovery", text);
  } else if (cur.recovery.days > 0) {
    push(out.notEnoughData, "recovery", `Recovery check-ins: only ${cur.recovery.days} ${cur.recovery.days === 1 ? "check-in" : "check-ins"}, not enough to compare.`);
  }

  // Pain
  const pain = cur.pain;
  if (pain.days > 0 && pain.maxIntensity !== null) {
    const base = `Pain logged on ${pain.days} ${pain.days === 1 ? "day" : "days"}; highest ${pain.maxIntensity} of 10${pain.area ? ` (${pain.area.replace(/_/g, " ")})` : ""}.`;
    if (pain.maxIntensity >= PAIN_PROFESSIONAL_INTENSITY) {
      push(out.needsAttention, "pain", `${base} A professional assessment may be worth considering.`);
    } else if (pain.days >= PAIN_REPEAT_DAYS) {
      push(out.needsAttention, "pain", base);
    } else {
      push(out.overview, "pain", base);
    }
  }

  // Weight (gated)
  const w = cur.weight;
  if (w.trend === "not enough data") {
    if (w.days > 0) push(out.notEnoughData, "weight", "Weight: not enough readings for a trend yet (it needs 14 days with readings).");
  } else if (w.avgKg !== null) {
    const diff = w.avgPrevWeekKg !== null ? r1(w.avgKg - w.avgPrevWeekKg) : null;
    push(
      out.overview,
      "weight",
      `Weight trend: ${w.trend}. 7-day average ${r1(w.avgKg)} kg${diff !== null && diff !== 0 ? `, ${Math.abs(diff)} kg ${diff > 0 ? "higher" : "lower"} than a week earlier` : ""}.`,
    );
  }

  // Averages (neutral)
  const days = (n: number) => `${n} of ${cur.days} days`;
  if (cur.protein.avgG !== null) push(out.overview, "avg-protein", `Average protein ${Math.round(cur.protein.avgG)} g (${days(cur.protein.days)} with data).`);
  if (cur.water.avgMl !== null) push(out.overview, "avg-water", `Average water ${Math.round(cur.water.avgMl)} ml (${days(cur.water.days)} with data).`);
  if (cur.steps.avg !== null) push(out.overview, "avg-steps", `Average steps ${Math.round(cur.steps.avg).toLocaleString("en-US")} (${days(cur.steps.days)} with data).`);

  // Measurements (monthly report)
  for (const m of measurementChanges) {
    const delta = m.deltaCm === null ? "no earlier reading to compare with" : m.deltaCm === 0 ? "unchanged since the end of last month" : `${Math.abs(m.deltaCm)} cm ${m.deltaCm > 0 ? "more" : "less"} than at the end of last month`;
    push(out.overview, `measure-${m.label}`, `${m.label}: ${r1(m.currentCm)} cm, ${delta}.`);
  }

  return out;
}
