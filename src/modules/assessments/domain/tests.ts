// The submaximal fitness tests PULSE offers. No max lifts, no all-out runs: every test is self-paced and
// stopped at the first sign of trouble.

export const ASSESSMENT_TESTS = ["six_min_walk_m", "sit_to_stand_30s", "incline_pushups", "plank_sec"] as const;
export type AssessmentTest = (typeof ASSESSMENT_TESTS)[number];

export function isAssessmentTest(v: unknown): v is AssessmentTest {
  return typeof v === "string" && (ASSESSMENT_TESTS as readonly string[]).includes(v);
}

export type TestDefinition = {
  id: AssessmentTest;
  label: string;
  unit: string;
  unitLabel: string;
  /** Inclusive plausible range for a recorded value. */
  min: number;
  max: number;
  step: number;
  /** All four: a higher number is a better result. */
  higherIsBetter: true;
  /** How to do it, in order. */
  instructions: string[];
  /** Read before starting. */
  safety: string[];
  /** Whether the test needs a note (the incline height for push-ups). */
  notesPrompt: string | null;
};

const COMMON_SAFETY = "Stop right away if you feel pain, dizziness, chest discomfort or unusual breathlessness.";

export const TEST_DEFINITIONS: Record<AssessmentTest, TestDefinition> = {
  six_min_walk_m: {
    id: "six_min_walk_m",
    label: "Six-minute walk",
    unit: "m",
    unitLabel: "metres",
    min: 50,
    max: 1200,
    step: 5,
    higherIsBetter: true,
    instructions: [
      "Mark out a flat, straight stretch (a track, or 30 m of pavement) so you can count laps.",
      "Walk back and forth at a comfortable, brisk pace for 6 minutes. You may slow down or rest if you need to.",
      "Do not jog or run. Note the total distance covered when the time is up.",
    ],
    safety: [COMMON_SAFETY, "Walk at a pace you could hold a conversation at. This is not a race."],
    notesPrompt: null,
  },
  sit_to_stand_30s: {
    id: "sit_to_stand_30s",
    label: "30-second sit-to-stand",
    unit: "reps",
    unitLabel: "reps",
    min: 0,
    max: 60,
    step: 1,
    higherIsBetter: true,
    instructions: [
      "Sit on a sturdy chair (about 43 cm high) against a wall, feet flat, arms crossed over your chest.",
      "For 30 seconds, stand up fully and sit back down, as many times as you comfortably can.",
      "Count only complete stands. Stop at 30 seconds, or sooner if your form slips.",
    ],
    safety: [COMMON_SAFETY, "Keep the chair against a wall so it can't slide."],
    notesPrompt: null,
  },
  incline_pushups: {
    id: "incline_pushups",
    label: "Incline push-ups",
    unit: "reps",
    unitLabel: "reps",
    min: 0,
    max: 100,
    step: 1,
    higherIsBetter: true,
    instructions: [
      "Place your hands on a stable surface (a bench or counter) and keep the same height every time you test.",
      "Keep a straight line from head to heels. Lower your chest toward the surface, then press back up.",
      "Count clean reps at a steady pace and stop when your form breaks down. You do not need to go to failure.",
    ],
    safety: [COMMON_SAFETY, "Stop before your hips sag or your shoulders feel pinched."],
    notesPrompt: "Incline height (for example, 60 cm bench), so the next test uses the same one.",
  },
  plank_sec: {
    id: "plank_sec",
    label: "Plank hold",
    unit: "sec",
    unitLabel: "seconds",
    min: 0,
    max: 900,
    step: 5,
    higherIsBetter: true,
    instructions: [
      "Rest on your forearms and toes, with a straight line from head to heels.",
      "Hold while breathing normally. Stop the clock the moment your hips sag or lift, or your form changes.",
      "Record the time at the point your form was still good, not how long you could survive.",
    ],
    safety: [COMMON_SAFETY, "Stop if your lower back aches. Never hold your breath."],
    notesPrompt: null,
  },
};

export const TEST_LABEL: Record<AssessmentTest, string> = Object.fromEntries(
  ASSESSMENT_TESTS.map((t) => [t, TEST_DEFINITIONS[t].label]),
) as Record<AssessmentTest, string>;

/** Is `value` a plausible result for `test`? */
export function isPlausibleResult(test: AssessmentTest, value: number): boolean {
  const d = TEST_DEFINITIONS[test];
  return Number.isFinite(value) && value >= d.min && value <= d.max;
}

export const TIMES_OF_DAY = ["morning", "afternoon", "evening"] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

export const SURFACES = ["track", "pavement", "treadmill", "indoor", "other"] as const;
export const FOOTWEAR = ["running shoes", "training shoes", "barefoot", "other"] as const;

export const ASSESSMENT_SAFETY_NOTE =
  "These are self-paced checks, not medical tests. Stop at any pain, dizziness or chest discomfort, and talk to a doctor or physiotherapist if you have concerns. PULSE is not medical advice.";
