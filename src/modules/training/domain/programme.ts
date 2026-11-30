import { toDbDate } from "@/lib/local-date";
import { totalRunSec, type RunPrescription } from "./run";

// The default 16-week programme as pure data. Exercises are referenced by library slug; the
// application layer resolves slugs to ids. Day of week uses 0 = Sunday ... 6 = Saturday.

export const PROGRAMME_WEEKS = 16;
export const DELOAD_WEEKS: readonly number[] = [4, 8, 12];
export const DELOAD_FACTOR = 0.7;
export const MAX_RUN_GROWTH = 0.1;

export type SessionKind = "gym" | "run" | "yoga" | "mobility" | "breathwork" | "rest";

export type ExerciseSlot = {
  slug: string;
  sets: number;
  repsMin: number | null;
  repsMax: number | null;
  durationSec?: number;
  rpe: number;
  restSec: number;
  incrementKg?: number;
  maxWeightKg?: number;
  notes?: string;
};

export type GuidedStep = {
  slug: string;
  durationSec: number;
  notes?: string;
  /** Breathing pacing (seconds in / out); never any holds. */
  pacing?: { inSec: number; outSec: number };
};

export type TemplateKey = "full_body_a" | "full_body_b" | "full_body_c" | "run" | "yoga_recovery" | "rest" | "morning_breathwork" | "morning_mobility";

export type TemplateSpec = {
  key: TemplateKey;
  name: string;
  kind: SessionKind;
  targetDurationMin: number;
  exercises: ExerciseSlot[];
  steps: GuidedStep[];
  notes: string;
};

export type WeekSessionSpec = { dayOfWeek: number; templateKey: TemplateKey; prescription: Record<string, unknown> | null };
export type PhaseSpec = { name: string; weekFrom: number; weekTo: number; focus: string };
export type WeekSpec = { weekNumber: number; phaseIndex: number; isDeload: boolean; notes: string | null; sessions: WeekSessionSpec[] };
export type ProgrammeSpec = { name: string; weeks: number; phases: PhaseSpec[]; templates: TemplateSpec[]; weekPlan: WeekSpec[] };

const upper = (extra: Partial<ExerciseSlot> = {}) => ({ incrementKg: 2.5, ...extra });
const lower = (extra: Partial<ExerciseSlot> = {}) => ({ incrementKg: 5, ...extra });

function gym(slug: string, sets: number, repsMin: number, repsMax: number, rpe: number, restSec: number, extra: Partial<ExerciseSlot> = {}): ExerciseSlot {
  return { slug, sets, repsMin, repsMax, rpe, restSec, ...extra };
}
function hold(slug: string, sets: number, durationSec: number, restSec = 45, extra: Partial<ExerciseSlot> = {}): ExerciseSlot {
  return { slug, sets, repsMin: null, repsMax: null, durationSec, rpe: 6, restSec, ...extra };
}

const FULL_BODY_A: ExerciseSlot[] = [
  gym("goblet-squat", 3, 8, 12, 7, 90, upper({ maxWeightKg: 32 })),
  gym("db-bench-press", 3, 8, 12, 7, 90, upper()),
  gym("seated-cable-row", 3, 8, 12, 7, 90, upper()),
  gym("hip-thrust", 3, 8, 12, 7, 90, lower()),
  gym("lateral-raise", 2, 10, 15, 8, 60, upper({ maxWeightKg: 10 })),
  hold("plank", 3, 30),
];
const FULL_BODY_B: ExerciseSlot[] = [
  gym("db-romanian-deadlift", 3, 8, 12, 7, 90, lower({ maxWeightKg: 40 })),
  gym("db-shoulder-press", 3, 8, 12, 7, 90, upper()),
  gym("lat-pulldown", 3, 8, 12, 7, 90, upper()),
  gym("split-squat", 3, 8, 10, 7, 90, upper({ notes: "Reps per side." })),
  gym("face-pull", 3, 12, 15, 7, 60, upper()),
  hold("side-plank", 2, 20, 45, { notes: "Each side." }),
  gym("biceps-curl", 2, 10, 15, 8, 60, upper()),
];
const FULL_BODY_C: ExerciseSlot[] = [
  gym("leg-press", 3, 8, 12, 7, 120, lower()),
  gym("incline-db-press", 3, 8, 12, 7, 90, upper()),
  gym("one-arm-db-row", 3, 8, 12, 7, 75, upper({ notes: "Reps per side." })),
  gym("lying-leg-curl", 3, 10, 15, 7, 75, upper()),
  gym("triceps-pushdown", 3, 10, 15, 8, 60, upper()),
  hold("farmer-carry", 3, 30, 75, { incrementKg: 2.5 }),
  gym("dead-bug", 2, 8, 10, 6, 45, {}),
];

const YOGA_STEPS: GuidedStep[] = [
  { slug: "cat-camel", durationSec: 90 },
  { slug: "thoracic-rotation", durationSec: 120, notes: "Both sides." },
  { slug: "hip-90-90", durationSec: 180, notes: "Both sides." },
  { slug: "worlds-greatest-stretch", durationSec: 180, notes: "Both sides." },
  { slug: "ankle-dorsiflexion-rocks", durationSec: 120, notes: "Both sides." },
  { slug: "calf-stretch-wall", durationSec: 90, notes: "Both sides." },
  { slug: "short-foot-activation", durationSec: 120, notes: "Both feet." },
  { slug: "tadasana", durationSec: 60 },
  { slug: "surya-namaskar-slow", durationSec: 300, notes: "About five slow rounds." },
  { slug: "trikonasana", durationSec: 120, notes: "Both sides." },
  { slug: "virabhadrasana-1", durationSec: 120, notes: "Both sides." },
  { slug: "virabhadrasana-2", durationSec: 120, notes: "Both sides." },
  { slug: "vrikshasana", durationSec: 90, notes: "Both sides." },
  { slug: "adho-mukha-svanasana", durationSec: 90 },
  { slug: "bhujangasana", durationSec: 60 },
  { slug: "setu-bandhasana", durationSec: 90 },
  { slug: "balasana", durationSec: 90 },
  { slug: "supta-matsyendrasana", durationSec: 120, notes: "Both sides." },
  { slug: "paschimottanasana", durationSec: 90 },
  { slug: "baddha-konasana", durationSec: 120 },
  { slug: "viparita-karani", durationSec: 180 },
  { slug: "extended-exhale-breathing", durationSec: 300, pacing: { inSec: 4, outSec: 6 } },
  { slug: "shavasana", durationSec: 300 },
];

const MORNING_BREATHWORK_STEPS: GuidedStep[] = [
  { slug: "diaphragmatic-breathing", durationSec: 120, pacing: { inSec: 4, outSec: 4 } },
  { slug: "extended-exhale-breathing", durationSec: 180, pacing: { inSec: 4, outSec: 6 } },
  { slug: "nadi-shodhana", durationSec: 180, pacing: { inSec: 4, outSec: 4 } },
  { slug: "bhramari", durationSec: 120, pacing: { inSec: 4, outSec: 6 } },
  { slug: "coherent-breathing", durationSec: 120, pacing: { inSec: 5, outSec: 6 } },
];

const MORNING_MOBILITY_STEPS: GuidedStep[] = [
  { slug: "cat-camel", durationSec: 90 },
  { slug: "thoracic-rotation", durationSec: 120, notes: "Both sides." },
  { slug: "hip-90-90", durationSec: 180, notes: "Both sides." },
  { slug: "hip-flexor-stretch", durationSec: 120, notes: "Both sides." },
  { slug: "worlds-greatest-stretch", durationSec: 150, notes: "Both sides." },
  { slug: "ankle-dorsiflexion-rocks", durationSec: 120, notes: "Both sides." },
  { slug: "calf-stretch-wall", durationSec: 90, notes: "Both sides." },
  { slug: "soleus-stretch", durationSec: 90, notes: "Both sides." },
  { slug: "short-foot-activation", durationSec: 120, notes: "Both feet." },
];

export const stepsDurationMin = (steps: readonly GuidedStep[]) => Math.round(steps.reduce((a, s) => a + s.durationSec, 0) / 60);

export const TEMPLATES: TemplateSpec[] = [
  { key: "full_body_a", name: "Full Body A", kind: "gym", targetDurationMin: 65, exercises: FULL_BODY_A, steps: [], notes: "Squat, press and pull focus." },
  { key: "full_body_b", name: "Full Body B", kind: "gym", targetDurationMin: 65, exercises: FULL_BODY_B, steps: [], notes: "Hinge, overhead press and single-leg focus." },
  { key: "full_body_c", name: "Full Body C", kind: "gym", targetDurationMin: 65, exercises: FULL_BODY_C, steps: [], notes: "Leg press, incline press and carries." },
  { key: "run", name: "Easy run / run-walk", kind: "run", targetDurationMin: 30, exercises: [], steps: [], notes: "Easy effort only. The walks are part of the plan." },
  { key: "yoga_recovery", name: "Yoga, mobility & recovery", kind: "yoga", targetDurationMin: stepsDurationMin(YOGA_STEPS), exercises: [], steps: YOGA_STEPS, notes: "Mobility, gentle asanas, five minutes of easy breathing and a final rest." },
  { key: "rest", name: "Rest", kind: "rest", targetDurationMin: 30, exercises: [], steps: [], notes: "Rest day. An easy walk is optional." },
  { key: "morning_breathwork", name: "Morning breathwork", kind: "breathwork", targetDurationMin: stepsDurationMin(MORNING_BREATHWORK_STEPS), exercises: [], steps: MORNING_BREATHWORK_STEPS, notes: "Gentle breathing only, no breath holds." },
  { key: "morning_mobility", name: "Morning mobility", kind: "mobility", targetDurationMin: stepsDurationMin(MORNING_MOBILITY_STEPS), exercises: [], steps: MORNING_MOBILITY_STEPS, notes: "Easy range-of-motion work to start the day." },
];

export const PHASES: PhaseSpec[] = [
  { name: "Foundation", weekFrom: 1, weekTo: 4, focus: "Learn the movements, build the habit and start run-walk gently." },
  { name: "Build", weekFrom: 5, weekTo: 8, focus: "Add load steadily and lengthen the running intervals." },
  { name: "Progress", weekFrom: 9, weekTo: 12, focus: "Keep progressing the main lifts while the run blocks get longer." },
  { name: "Consolidate", weekFrom: 13, weekTo: 16, focus: "Lock in your strength and easy running, then reassess." },
];

const RUN_REPS = [6, 6, 6, 6, 6, 6, 6, 6, 5, 5, 4, 4, 4, 3, 3, 3];
const WALK_SEC = [120, 120, 110, 120, 105, 100, 90, 100, 90, 90, 75, 90, 75, 60, 60, 60];
const WARM_COOL_SEC = 300;
const floor5 = (n: number) => Math.floor(n / 5) * 5;

export type RunWeek = { weekNumber: number; isDeload: boolean; reps: number; runSec: number; walkSec: number; totalRunSec: number; prescription: RunPrescription };

/**
 * Conservative run-walk progression. Total run time grows by at most 10% over the last
 * non-deload week; deload weeks drop to about 90% of it. No sprints or hard efforts.
 */
export function buildRunWeeks(): RunWeek[] {
  const out: RunWeek[] = [];
  let base = 0;
  for (let w = 1; w <= PROGRAMME_WEEKS; w++) {
    const isDeload = DELOAD_WEEKS.includes(w);
    const reps = RUN_REPS[w - 1];
    const walkSec = WALK_SEC[w - 1];
    let runSec: number;
    if (w === 1) runSec = 60;
    else if (isDeload) runSec = floor5((base * 0.9) / reps);
    else runSec = floor5((base * (1 + MAX_RUN_GROWTH)) / reps);
    const prescription: RunPrescription = {
      blocks: [
        { type: "warmup", sec: WARM_COOL_SEC },
        { type: "run", sec: runSec },
        { type: "walk", sec: walkSec },
        { type: "cooldown", sec: WARM_COOL_SEC },
      ],
      repeat: reps,
    };
    const total = totalRunSec(prescription);
    if (!isDeload) base = total;
    out.push({ weekNumber: w, isDeload, reps, runSec, walkSec, totalRunSec: total, prescription });
  }
  return out;
}

const WEEK_LAYOUT: { dayOfWeek: number; templateKey: TemplateKey }[] = [
  { dayOfWeek: 1, templateKey: "full_body_a" },
  { dayOfWeek: 2, templateKey: "run" },
  { dayOfWeek: 3, templateKey: "full_body_b" },
  { dayOfWeek: 4, templateKey: "run" },
  { dayOfWeek: 5, templateKey: "full_body_c" },
  { dayOfWeek: 6, templateKey: "yoga_recovery" },
  { dayOfWeek: 0, templateKey: "rest" },
];

/** Sets for a lighter week: about -30%, never below 2 and never above the template. */
export function adjustSets(sets: number, volumeFactor: number | null | undefined): number {
  if (volumeFactor == null || volumeFactor >= 1) return sets;
  return Math.min(sets, Math.max(2, Math.round(sets * volumeFactor)));
}

export function buildProgramme(): ProgrammeSpec {
  const runWeeks = buildRunWeeks();
  const weekPlan: WeekSpec[] = runWeeks.map((rw) => {
    const w = rw.weekNumber;
    const phaseIndex = PHASES.findIndex((p) => w >= p.weekFrom && w <= p.weekTo);
    const sessions: WeekSessionSpec[] = WEEK_LAYOUT.map((s) => {
      let prescription: Record<string, unknown> | null = null;
      if (s.templateKey === "run") prescription = { ...rw.prescription, runType: "run_walk" };
      else if (rw.isDeload && ["full_body_a", "full_body_b", "full_body_c"].includes(s.templateKey)) {
        prescription = { volumeFactor: DELOAD_FACTOR };
      }
      return { ...s, prescription };
    });
    let notes: string | null = null;
    if (rw.isDeload) notes = "Lighter week: about 30% less gym volume and a little less running. Keep the movement quality high.";
    if (w === PROGRAMME_WEEKS) {
      notes = "Assessment week: repeat your baseline checks (submaximal only) and compare how far you have come. Keep every effort comfortable.";
    }
    return { weekNumber: w, phaseIndex, isDeload: rw.isDeload, notes, sessions };
  });
  return { name: "16-week recomposition", weeks: PROGRAMME_WEEKS, phases: PHASES, templates: TEMPLATES, weekPlan };
}

/** 1-based programme week that `localDate` falls in, or null before the start / after the last week. */
export function weekNumberOn(startDate: string, localDate: string, weeks: number): number | null {
  const diff = Math.round((toDbDate(localDate).getTime() - toDbDate(startDate).getTime()) / 86_400_000);
  if (diff < 0) return null;
  const w = Math.floor(diff / 7) + 1;
  return w > weeks ? null : w;
}
