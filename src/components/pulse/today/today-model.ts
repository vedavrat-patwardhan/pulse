import type { RingDay, RingGoal } from "@/components/activity-rings";
import type { MealType } from "@/modules/nutrition/domain/nutrition";
import type { WaterLogView } from "@/modules/nutrition/types";
import type { CheckIn } from "@/modules/recovery";
import type { PainWarning } from "@/modules/recovery/domain/pain";
import type { StepDay } from "@/modules/steps";
import type { SleepNight, SleepTargets } from "@/modules/sleep";

// Pure view-model helpers for Today's wiring of nutrition, training, recovery, sleep and steps.
// No React, no server imports (types only), so client components and unit tests can use it.

/** One independently loaded piece of the page; a failure shows a calm inline note instead of breaking Today. */
export type Loaded<T> = { ok: true; data: T } | { ok: false };

export type MealSummary = { type: MealType; mealId: string | null; kcal: number; proteinG: number; entries: number };

export type NutritionToday = {
  meals: MealSummary[];
  kcal: number;
  kcalTarget: number | null;
  proteinG: number;
  proteinMinG: number | null;
  proteinMaxG: number | null;
  waterTargetMl: number | null;
  waterLogs: WaterLogView[];
};

export type SleepToday = { night: SleepNight | null; targets: SleepTargets };
export type StepsToday = { day: StepDay | null; target: number | null };
export type TrainingToday = {
  active: { id: string; kind: string } | null;
  /** Run templates only: recent shin/calf/foot pain means holding this week's volume. */
  runGuardMessage: string | null;
};

export type TodayExtras = {
  nutrition: Loaded<NutritionToday>;
  checkIn: Loaded<CheckIn | null>;
  sleep: Loaded<SleepToday>;
  steps: Loaded<StepsToday>;
  pain: Loaded<PainWarning[]>;
  training: Loaded<TrainingToday>;
};

// ── Meals ──────────────────────────────────────────────────────────────────

const TITLE_MEAL: [RegExp, MealType][] = [
  [/breakfast/i, "breakfast"],
  [/lunch/i, "lunch"],
  [/snack/i, "snack"],
  [/dinner|supper/i, "dinner"],
];

/** The meal type nearest a time of day: before 10:30 breakfast, 15:00 lunch, 17:30 snack, then dinner. */
export function mealTypeForMinute(minute: number): MealType {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  if (m < 630) return "breakfast";
  if (m < 900) return "lunch";
  if (m < 1050) return "snack";
  return "dinner";
}

/** The meal an activity stands for: null unless it is a meal activity. Title wins, then the time of day. */
export function mealTypeForActivity(a: { category: string; title: string; plannedStartMinute: number }): MealType | null {
  if (a.category !== "meal") return null;
  for (const [re, type] of TITLE_MEAL) if (re.test(a.title)) return type;
  return mealTypeForMinute(a.plannedStartMinute);
}

export const mealLogHref = (type: MealType, date: string) => `/nutrition/log/${type}?date=${date}`;

/** What was logged for an activity's meal: matched by its `mealId`, else by meal type. null when nothing is logged. */
export function loggedForMeal(
  a: { category: string; title: string; plannedStartMinute: number; mealId?: string | null },
  meals: readonly MealSummary[],
): MealSummary | null {
  const type = mealTypeForActivity(a);
  if (!type) return null;
  const hit = (a.mealId ? meals.find((m) => m.mealId === a.mealId) : undefined) ?? meals.find((m) => m.type === type);
  return hit && hit.entries > 0 ? hit : null;
}

// ── Rings ──────────────────────────────────────────────────────────────────

export type RingInputs = {
  /** Activities done, and those that count towards the day. */
  planDone: number;
  planCountable: number;
  proteinG: number | null;
  proteinMinG: number | null;
  waterMl: number | null;
  waterTargetMl: number | null;
};

const COUNT: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };

const hasProtein = (i: RingInputs) => i.proteinMinG !== null && i.proteinMinG > 0 && i.proteinG !== null;
const hasWater = (i: RingInputs) => i.waterTargetMl !== null && i.waterTargetMl > 0 && i.waterMl !== null;

/**
 * Plan first, then protein and water, each only when its target exists. The plan ring is always
 * there (a ring needs a goal, so an empty plan uses 1) so the widget never renders empty.
 */
export function buildRingGoals(i: RingInputs): RingGoal[] {
  const goals: RingGoal[] = [{ id: "plan", label: "Activities done", goal: Math.max(1, i.planCountable), format: COUNT }];
  if (hasProtein(i)) goals.push({ id: "protein", label: "Protein (g)", goal: i.proteinMinG as number, format: COUNT });
  if (hasWater(i)) goals.push({ id: "water", label: "Water (ml)", goal: i.waterTargetMl as number, format: COUNT });
  return goals;
}

/** Live values for the viewed day, in the same order as `buildRingGoals`. */
export function buildRingValues(i: RingInputs): (number | null)[] {
  const values: (number | null)[] = [i.planCountable > 0 ? i.planDone : null];
  if (hasProtein(i)) values.push(i.proteinG);
  if (hasWater(i)) values.push(i.waterMl);
  return values;
}

/**
 * The week strip. The viewed day carries every ring's live value. Other days only know the stored
 * plan share (scaled onto this day's plan goal); their other rings are null (not recorded here).
 */
export function buildRingDays(opts: {
  weekDates: readonly string[];
  weekPct: readonly (number | null)[];
  viewed: string;
  goals: readonly RingGoal[];
  live: readonly (number | null)[];
  labelFor: (date: string) => { label: string; title: string };
}): RingDay[] {
  const planGoal = opts.goals[0]?.goal ?? 1;
  return opts.weekDates.map((key, i) => {
    const { label, title } = opts.labelFor(key);
    if (key === opts.viewed) return { key, label, title, values: [...opts.live] };
    const pct = opts.weekPct[i] ?? null;
    const values = opts.goals.map((_, g) => (g === 0 && pct !== null ? (pct / 100) * planGoal : null));
    return { key, label, title, values };
  });
}

// ── Quick log ──────────────────────────────────────────────────────────────

export type QuickLogFlags = {
  startNext: boolean;
  doneNow: boolean;
  water: boolean;
  meal: boolean;
  checkIn: boolean;
  sleep: boolean;
  steps: boolean;
  pain: boolean;
};

/**
 * Which one-tap actions to offer. Future days log nothing (only "Add activity" stays, always).
 * Past days can still log meals, check-in, sleep, steps and pain, but not water (it is stamped "now")
 * or start/finish the next activity. Sleep is offered only while the night is not logged.
 */
export function quickLogFlags(i: { date: string; today: string; hasNext: boolean; sleepLogged: boolean }): QuickLogFlags {
  const isToday = i.date === i.today;
  const logging = i.date <= i.today;
  return {
    startNext: isToday && i.hasNext,
    doneNow: isToday && i.hasNext,
    water: isToday,
    meal: logging,
    checkIn: logging,
    sleep: logging && !i.sleepLogged,
    steps: logging,
    pain: logging,
  };
}

// ── Lines under the rings ──────────────────────────────────────────────────

const compactDuration = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
};

/** "7h30–8h", "7h+", "up to 8h"; null with no target. */
export function sleepTargetLabel(minMin: number | null, maxMin: number | null): string | null {
  if (minMin !== null && maxMin !== null) return `${compactDuration(minMin)}–${compactDuration(maxMin)}`;
  if (minMin !== null) return `${compactDuration(minMin)}+`;
  if (maxMin !== null) return `up to ${compactDuration(maxMin)}`;
  return null;
}

/** "7h 12m · target 7h30–8h"; null when last night is not logged. */
export function sleepLine(night: { durationMin: number } | null, targets: Pick<SleepTargets, "targetMinMin" | "targetMaxMin">): string | null {
  if (!night) return null;
  const h = Math.floor(night.durationMin / 60);
  const m = night.durationMin % 60;
  const dur = m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}m`;
  const target = sleepTargetLabel(targets.targetMinMin, targets.targetMaxMin);
  return target ? `${dur} · target ${target}` : dur;
}

/** "6,420 steps · target 8,000"; null when nothing is logged (missing is not zero). */
export function stepsLine(steps: number | null, target: number | null): string | null {
  if (steps === null) return null;
  const n = new Intl.NumberFormat("en-GB");
  return `${n.format(steps)} steps${target ? ` · target ${n.format(target)}` : ""}`;
}

/** "Check-in done · average 3.4 of 5"; null when there is no check-in. */
export function recoveryLine(checkIn: { average: number | null } | null): string | null {
  if (!checkIn) return null;
  return checkIn.average === null ? "Check-in done" : `Check-in done · average ${checkIn.average.toFixed(1)} of 5`;
}

// ── Training ───────────────────────────────────────────────────────────────

/** "Start workout" / "Resume workout" for gym, "Start run", "Start session" otherwise. */
export function trainingActionLabel(category: string, resuming: boolean): string {
  const verb = resuming ? "Resume" : "Start";
  if (category === "gym") return `${verb} workout`;
  if (category === "run") return `${verb} run`;
  return `${verb} session`;
}
