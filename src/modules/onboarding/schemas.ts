import { z } from "zod";
import { isValidTimeZone } from "@/lib/time";
import { localDateSchema } from "@/lib/local-date";

// Onboarding steps (docs/02): profile -> body -> routine & sleep -> nutrition & water ->
// training -> reminders. Nothing here has defaults: `undefined` means "leave as is", and
// `null` means "clear". The partial form (used by the personal pre-fill seed) reuses the
// same step schemas.

const num = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();
const int = (min: number, max: number) => z.number().int().min(min).max(max).nullable().optional();
const text = (max: number) => z.string().trim().max(max).nullable().optional();

const timezoneSchema = z.string().refine(isValidTimeZone, "Unknown IANA timezone");

export const lifestyleSchema = z.object({
  deskHoursMin: num(0, 24),
  deskHoursMax: num(0, 24),
  stepsTypical: int(0, 100_000),
  preferredWorkoutTime: text(40),
  maxTrainingMin: int(0, 600),
  pushups: int(0, 200),
  pullups: int(0, 100),
  easyCardioMin: int(0, 240),
  trainingAvailability: text(500),
  trainingEquipment: text(300),
});

export const profileStepSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  birthDate: localDateSchema.nullable().optional(),
  heightCm: num(50, 260),
  sex: z.enum(["male", "female", "other"]).nullable().optional(),
  goals: z.array(z.string().trim().min(1).max(100)).max(12).optional(),
  lifestyle: lifestyleSchema.optional(),
  dietPattern: z
    .enum(["eggetarian", "vegetarian", "vegan", "non_vegetarian", "pescatarian", "other"])
    .nullable()
    .optional(),
  dietNotes: text(1000),
  exerciseConsiderations: text(1000),
});

export const bodyMetricsSchema = z.object({
  weightKg: num(20, 400),
  bodyFatPct: num(1, 80),
  fatMassKg: num(0, 300),
  skeletalMuscleMassKg: num(0, 150),
  bodyWaterKg: num(0, 150),
  bmrKcal: num(500, 6000),
  restingHrBpm: num(20, 250),
  vo2max: num(5, 100),
});

export const bodyMeasurementsSchema = z.object({
  /** Unit the values below were typed in; stored canonically in cm. */
  unit: z.enum(["cm", "in"]),
  waistNavel: num(0.1, 400),
  waistNarrowest: num(0.1, 400),
  chest: num(0.1, 400),
  hips: num(0.1, 400),
  thigh: num(0.1, 400),
});

export const bodyStepSchema = z.object({
  /** Local date the readings were taken (default: today). */
  measuredAt: localDateSchema.optional(),
  /** Free text, e.g. "manual" or "smart_scale:<model>" (default "manual"). */
  source: z.string().trim().min(1).max(60).optional(),
  metrics: bodyMetricsSchema.optional(),
  measurements: bodyMeasurementsSchema.optional(),
});

const minuteOfDay = int(0, 2879);

export const routineStepSchema = z.object({
  timezone: timezoneSchema,
  wakeMinute: minuteOfDay,
  bedMinute: minuteOfDay,
  sleepTargetMinMin: int(0, 1440),
  sleepTargetMaxMin: int(0, 1440),
});

export const nutritionStepSchema = z.object({
  kcalTarget: int(0, 10_000),
  proteinMinG: int(0, 1000),
  proteinMaxG: int(0, 1000),
  fatMinG: int(0, 1000),
  fatMaxG: int(0, 1000),
  fibreTargetG: int(0, 500),
  waterTargetMl: int(0, 20_000),
});

export const trainingStepSchema = z.object({
  /** Create the default weekly templates (Gym / Run / Yoga / Rest). Default true. */
  acceptDefaultTemplates: z.boolean().optional(),
});

/** Stored as `UserSettings.reminderPrefs` until ReminderRule rows exist. */
export const remindersStepSchema = z.record(z.string(), z.json());

export const onboardingInputSchema = z.object({
  profile: profileStepSchema,
  body: bodyStepSchema.optional(),
  routine: routineStepSchema,
  nutrition: nutritionStepSchema.optional(),
  training: trainingStepSchema.optional(),
  reminders: remindersStepSchema.optional(),
});
export type OnboardingInput = z.input<typeof onboardingInputSchema>;
export type OnboardingData = z.output<typeof onboardingInputSchema>;

/** Same steps, every field optional: the shape of `personal.local.json`. */
export const onboardingPartialSchema = z.object({
  profile: profileStepSchema.partial().optional(),
  body: bodyStepSchema.optional(),
  routine: routineStepSchema.partial().optional(),
  nutrition: nutritionStepSchema.optional(),
  training: trainingStepSchema.optional(),
  reminders: remindersStepSchema.optional(),
});
export type OnboardingPartial = z.output<typeof onboardingPartialSchema>;
