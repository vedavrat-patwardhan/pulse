import { fromDbDate, isLocalDate } from "@/lib/local-date";
import { formatMinute, todayIn } from "@/lib/time";
import { onboardingInputSchema, type OnboardingInput } from "@/modules/onboarding/schemas";

// Pure model for the onboarding form: form values (strings, so an empty box means "not set"),
// unit/time helpers, the mapping to/from the domain input, and validation that reuses
// `onboardingInputSchema`. Nothing here touches React, Next or the database.

export const SUGGESTED_GOALS = [
  "Reduce overall body fat",
  "Build a lean, athletic physique",
  "Improve strength and muscle development",
  "Progress towards visible abdominal definition",
  "Improve cardiovascular endurance and VO2 max",
  "Improve mobility, posture and flexibility",
  "Build consistent sleep and recovery habits",
  "Improve general health and daily energy",
] as const;
export const MAX_GOALS = 12;

export const DIET_OPTIONS = [
  { value: "eggetarian", label: "Eggetarian" },
  { value: "vegetarian", label: "Vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "pescatarian", label: "Pescatarian" },
  { value: "non_vegetarian", label: "Non-vegetarian" },
  { value: "other", label: "Other" },
] as const;
export type DietPattern = (typeof DIET_OPTIONS)[number]["value"];

export const METRIC_FIELDS = [
  { key: "weightKg", type: "weight", label: "Weight", unit: "kg" },
  { key: "bodyFatPct", type: "body_fat_pct", label: "Body fat", unit: "%" },
  { key: "fatMassKg", type: "fat_mass", label: "Fat mass", unit: "kg" },
  { key: "skeletalMuscleMassKg", type: "skeletal_muscle_mass", label: "Skeletal muscle mass", unit: "kg" },
  { key: "bodyWaterKg", type: "body_water", label: "Body water", unit: "kg" },
  { key: "bmrKcal", type: "bmr", label: "BMR", unit: "kcal" },
  { key: "restingHrBpm", type: "resting_hr", label: "Resting heart rate", unit: "bpm" },
  { key: "vo2max", type: "vo2max", label: "VO₂max", unit: "ml/kg/min" },
] as const;
export type MetricKey = (typeof METRIC_FIELDS)[number]["key"];

export const MEASUREMENT_FIELDS = [
  { key: "waistNavel", site: "waist_navel", label: "Waist at navel" },
  { key: "waistNarrowest", site: "waist_narrowest", label: "Narrowest waist" },
  { key: "chest", site: "chest", label: "Chest" },
  { key: "hips", site: "hips", label: "Hips" },
  { key: "thigh", site: "thigh", label: "Thigh" },
] as const;
export type MeasurementKey = (typeof MEASUREMENT_FIELDS)[number]["key"];
export type LengthUnit = "cm" | "in";

export const NUTRITION_KEYS = [
  "kcalTarget",
  "proteinMinG",
  "proteinMaxG",
  "fatMinG",
  "fatMaxG",
  "fibreTargetG",
  "waterTargetMl",
] as const;
export type NutritionKey = (typeof NUTRITION_KEYS)[number];

export const REMINDER_SWITCHES = [
  { key: "wake", label: "Wake-up", description: "A gentle start to the day." },
  { key: "workout", label: "Workout", description: "Before a planned session." },
  { key: "meals", label: "Meals", description: "Around your usual meal times." },
  { key: "water", label: "Water", description: "An occasional nudge, never a quota." },
  { key: "movement", label: "Movement breaks", description: "A short stretch or walk during long desk hours." },
  { key: "sleep", label: "Sleep wind-down", description: "Ahead of your bedtime." },
  { key: "checkin", label: "Daily check-in", description: "A moment to note how you feel." },
] as const;
export type ReminderKey = (typeof REMINDER_SWITCHES)[number]["key"];

export interface FormValues {
  displayName: string;
  birthDate: string;
  heightCm: string;
  goals: string[];
  deskHoursMin: string;
  deskHoursMax: string;
  stepsTypical: string;
  preferredWorkoutTime: string;
  maxTrainingMin: string;
  pushups: string;
  pullups: string;
  easyCardioMin: string;
  trainingAvailability: string;
  trainingEquipment: string;
  dietPattern: DietPattern | "";
  dietNotes: string;
  exerciseConsiderations: string;
  metrics: Record<MetricKey, string>;
  measurementUnit: LengthUnit;
  measurements: Record<MeasurementKey, string>;
  measuredAt: string;
  source: string;
  timezone: string;
  /** "HH:MM" */
  wake: string;
  /** "HH:MM" clock time; after-midnight is inferred from the wake time. */
  bed: string;
  /** Hours as text, e.g. "7.5". */
  sleepMin: string;
  sleepMax: string;
  nutrition: Record<NutritionKey, string>;
  reminders: Record<ReminderKey, boolean> & { quietEnabled: boolean; quietStart: string; quietEnd: string };
}

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export function emptyValues(timezone: string = DEFAULT_TIMEZONE): FormValues {
  return {
    displayName: "",
    birthDate: "",
    heightCm: "",
    goals: [],
    deskHoursMin: "",
    deskHoursMax: "",
    stepsTypical: "",
    preferredWorkoutTime: "",
    maxTrainingMin: "",
    pushups: "",
    pullups: "",
    easyCardioMin: "",
    trainingAvailability: "",
    trainingEquipment: "",
    dietPattern: "",
    dietNotes: "",
    exerciseConsiderations: "",
    metrics: Object.fromEntries(METRIC_FIELDS.map((m) => [m.key, ""])) as Record<MetricKey, string>,
    measurementUnit: "cm",
    measurements: Object.fromEntries(MEASUREMENT_FIELDS.map((m) => [m.key, ""])) as Record<MeasurementKey, string>,
    measuredAt: "",
    source: "",
    timezone,
    wake: "",
    bed: "",
    sleepMin: "",
    sleepMax: "",
    nutrition: Object.fromEntries(NUTRITION_KEYS.map((k) => [k, ""])) as Record<NutritionKey, string>,
    reminders: {
      wake: false,
      workout: false,
      meals: false,
      water: false,
      movement: false,
      sleep: false,
      checkin: false,
      quietEnabled: false,
      quietStart: "",
      quietEnd: "",
    },
  };
}

// ---------------------------------------------------------------- units & time

const round1 = (n: number) => Math.round(n * 10) / 10;

export const cmToIn = (cm: number) => round1(cm / 2.54);
export const inToCm = (inches: number) => round1(inches * 2.54);

/** Converts a typed length between units; blank or non-numeric text is returned as is. */
export function convertLength(text: string, from: LengthUnit, to: LengthUnit): string {
  if (from === to) return text;
  const n = Number(text);
  if (text.trim() === "" || !Number.isFinite(n)) return text;
  return String(from === "cm" ? cmToIn(n) : inToCm(n));
}

/** "HH:MM" -> minutes since midnight, or null when blank/invalid. */
export function hhmmToMinutes(text: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** Minutes -> "HH:MM" (wraps past midnight). */
export const minutesToHHMM = (minute: number) => formatMinute(minute);

/**
 * A bedtime clock time becomes a minute >= 1440 only when it falls after midnight, i.e. it is
 * earlier on the clock than the wake time (22:30 -> 1350, 00:30 with a 06:00 wake -> 1470).
 * Without a wake time, clock times before 04:00 count as after midnight.
 */
export function bedMinuteFrom(wakeMinute: number | null, bedClockMinute: number): number {
  const reference = wakeMinute ?? 4 * 60;
  return bedClockMinute < reference ? bedClockMinute + 1440 : bedClockMinute;
}

/** Minutes between going to bed and waking up the next morning; null when not computable. */
export function timeInBedMinutes(wakeMinute: number | null, bedMinute: number | null): number | null {
  if (wakeMinute === null || bedMinute === null) return null;
  let d = wakeMinute + 1440 - bedMinute;
  if (d <= 0) d += 1440;
  return d > 0 && d < 1440 ? d : null;
}

/** 465 -> "7h 45m", 480 -> "8h", 45 -> "45m". */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export const hoursToMinutes = (hours: number) => Math.round(hours * 60);
export const minutesToHoursText = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100);

/** Whole years between a birth date and `today` (both "YYYY-MM-DD"); null if unusable or in the future. */
export function ageFromBirthDate(birthDate: string, today: string): number | null {
  if (!isLocalDate(birthDate) || !isLocalDate(today) || birthDate > today) return null;
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let age = ty - by;
  if (tm < bm || (tm === bm && td < bd)) age -= 1;
  return age;
}

// ---------------------------------------------------------------- form <-> domain

const numOrNull = (text: string): number | null => {
  const t = text.trim();
  return t === "" ? null : Number(t);
};
const textOrNull = (text: string): string | null => {
  const t = text.trim();
  return t === "" ? null : t;
};

export function toOnboardingInput(v: FormValues): OnboardingInput {
  const metrics: Record<string, number> = {};
  for (const { key } of METRIC_FIELDS) {
    const n = numOrNull(v.metrics[key]);
    if (n !== null) metrics[key] = n;
  }
  const measurements: Record<string, number> = {};
  for (const { key } of MEASUREMENT_FIELDS) {
    const n = numOrNull(v.measurements[key]);
    if (n !== null) measurements[key] = n;
  }
  const hasMetrics = Object.keys(metrics).length > 0;
  const hasMeasurements = Object.keys(measurements).length > 0;

  const wake = hhmmToMinutes(v.wake);
  const bedClock = hhmmToMinutes(v.bed);
  const sleepMin = numOrNull(v.sleepMin);
  const sleepMax = numOrNull(v.sleepMax);
  const n = v.nutrition;
  const r = v.reminders;

  return {
    profile: {
      displayName: v.displayName.trim(),
      birthDate: v.birthDate || null,
      heightCm: numOrNull(v.heightCm),
      goals: v.goals,
      lifestyle: {
        deskHoursMin: numOrNull(v.deskHoursMin),
        deskHoursMax: numOrNull(v.deskHoursMax),
        stepsTypical: numOrNull(v.stepsTypical),
        preferredWorkoutTime: textOrNull(v.preferredWorkoutTime),
        maxTrainingMin: numOrNull(v.maxTrainingMin),
        pushups: numOrNull(v.pushups),
        pullups: numOrNull(v.pullups),
        easyCardioMin: numOrNull(v.easyCardioMin),
        trainingAvailability: textOrNull(v.trainingAvailability),
        trainingEquipment: textOrNull(v.trainingEquipment),
      },
      dietPattern: v.dietPattern || null,
      dietNotes: textOrNull(v.dietNotes),
      exerciseConsiderations: textOrNull(v.exerciseConsiderations),
    },
    body:
      hasMetrics || hasMeasurements
        ? {
            measuredAt: v.measuredAt || undefined,
            source: textOrNull(v.source) ?? undefined,
            metrics: hasMetrics ? metrics : undefined,
            measurements: hasMeasurements ? { unit: v.measurementUnit, ...measurements } : undefined,
          }
        : undefined,
    routine: {
      timezone: v.timezone,
      wakeMinute: wake,
      bedMinute: bedClock === null ? null : bedMinuteFrom(wake, bedClock),
      sleepTargetMinMin: sleepMin === null ? null : hoursToMinutes(sleepMin),
      sleepTargetMaxMin: sleepMax === null ? null : hoursToMinutes(sleepMax),
    },
    nutrition: Object.fromEntries(NUTRITION_KEYS.map((k) => [k, numOrNull(n[k])])) as Record<NutritionKey, number | null>,
    training: { acceptDefaultTemplates: true },
    reminders: {
      ...Object.fromEntries(REMINDER_SWITCHES.map(({ key }) => [key, r[key]])),
      quietHours: {
        enabled: r.quietEnabled,
        startMinute: hhmmToMinutes(r.quietStart),
        endMinute: hhmmToMinutes(r.quietEnd),
      },
    },
  };
}

// ---------------------------------------------------------------- steps & field ownership

export const STEP_IDS = ["about", "body", "routine", "nutrition", "training", "reminders"] as const;
export type StepId = (typeof STEP_IDS)[number];
export const REVIEW_STEP = STEP_IDS.length;

export const STEP_META: Record<StepId, { label: string; title: string }> = {
  about: { label: "About you", title: "A little about you" },
  body: { label: "Body baseline", title: "Where you're starting from" },
  routine: { label: "Routine & sleep", title: "Your daily rhythm" },
  nutrition: { label: "Nutrition & water", title: "Starting targets" },
  training: { label: "Training baseline", title: "How training feels today" },
  reminders: { label: "Reminders", title: "Gentle reminders" },
};

export const STEP_FIELDS: Record<StepId, string[]> = {
  about: [
    "displayName",
    "birthDate",
    "heightCm",
    "goals",
    "deskHoursMin",
    "deskHoursMax",
    "stepsTypical",
    "preferredWorkoutTime",
    "maxTrainingMin",
    "dietPattern",
    "dietNotes",
    "exerciseConsiderations",
  ],
  body: [
    ...METRIC_FIELDS.map((m) => `metrics.${m.key}`),
    ...MEASUREMENT_FIELDS.map((m) => `measurements.${m.key}`),
    "measuredAt",
    "source",
  ],
  routine: ["timezone", "wake", "bed", "sleepMin", "sleepMax"],
  nutrition: NUTRITION_KEYS.map((k) => `nutrition.${k}`),
  training: ["pushups", "pullups", "easyCardioMin", "trainingAvailability", "trainingEquipment"],
  reminders: ["reminders.quietStart", "reminders.quietEnd"],
};

/** Which step (index) owns a form field name, or -1. */
export function stepOfField(field: string): number {
  return STEP_IDS.findIndex((id) => STEP_FIELDS[id].includes(field));
}

export const FORM_ERROR = "_form";

/** Maps a zod issue path from `onboardingInputSchema` to a form field name (or FORM_ERROR). */
export function fieldFromPath(path: ReadonlyArray<PropertyKey>): string {
  const [a, b, c] = path.map(String);
  switch (a) {
    case "profile":
      if (b === "lifestyle" && c) return c;
      return b && STEP_FIELDS.about.includes(b) ? b : FORM_ERROR;
    case "body":
      if (b === "measuredAt" || b === "source") return b;
      if (b === "metrics" && c) return `metrics.${c}`;
      if (b === "measurements" && c) return c === "unit" ? "measurementUnit" : `measurements.${c}`;
      return FORM_ERROR;
    case "routine":
      return (
        ({ timezone: "timezone", wakeMinute: "wake", bedMinute: "bed", sleepTargetMinMin: "sleepMin", sleepTargetMaxMin: "sleepMax" } as Record<string, string>)[b ?? ""] ??
        FORM_ERROR
      );
    case "nutrition":
      return b ? `nutrition.${b}` : FORM_ERROR;
    default:
      return FORM_ERROR;
  }
}

/**
 * The server action reports only the first zod issue as "profile.displayName: message".
 * Returns the matching field and message when the text has that shape.
 */
export function parseServerError(error: string): { field: string; message: string } | null {
  const m = /^((?:profile|body|routine|nutrition|training|reminders)(?:\.[\w]+)*): ([\s\S]+)$/.exec(error);
  if (!m) return null;
  const field = fieldFromPath(m[1].split("."));
  return field === FORM_ERROR ? null : { field, message: m[2] };
}

type ZodIssueLike = {
  code: string;
  message: string;
  path: PropertyKey[];
  minimum?: number | bigint;
  maximum?: number | bigint;
  origin?: string;
  expected?: string;
};

function friendlyMessage(issue: ZodIssueLike): string {
  if (issue.code === "invalid_type") {
    return issue.expected === "int" ? "Use a whole number." : "Enter a number.";
  }
  if (issue.code === "too_small") {
    if (issue.origin === "string" && Number(issue.minimum) <= 1) return "This can't be empty.";
    if (issue.origin === "number") return `Must be at least ${issue.minimum}.`;
  }
  if (issue.code === "too_big") {
    if (issue.origin === "number") return `Must be at most ${issue.maximum}.`;
    if (issue.origin === "array") return `Choose up to ${issue.maximum} goals.`;
    if (issue.origin === "string") return `Keep this under ${issue.maximum} characters.`;
  }
  if (issue.code === "invalid_format" || issue.code === "custom") return issue.message;
  return "Check this value.";
}

const numeric = (text: string) => (text.trim() === "" ? null : Number(text));

/** Validates the whole form; returns `{ fieldName: message }` (empty when valid). First message per field wins. */
export function validateValues(v: FormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  const add = (field: string, message: string) => {
    if (!(field in errors)) errors[field] = message;
  };

  const parsed = onboardingInputSchema.safeParse(toOnboardingInput(v));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = fieldFromPath(issue.path);
      const msg = field === "displayName" ? "Add the name you'd like PULSE to use." : friendlyMessage(issue as ZodIssueLike);
      add(field, msg);
    }
  }

  const ordered = (label: string, lo: string, hi: string, loField: string) => {
    const a = numeric(lo);
    const b = numeric(hi);
    if (a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b) && a > b) {
      add(loField, `${label} minimum can't exceed the maximum.`);
    }
  };
  ordered("Desk hours", v.deskHoursMin, v.deskHoursMax, "deskHoursMin");
  ordered("Protein", v.nutrition.proteinMinG, v.nutrition.proteinMaxG, "nutrition.proteinMinG");
  ordered("Fat", v.nutrition.fatMinG, v.nutrition.fatMaxG, "nutrition.fatMinG");
  ordered("Sleep", v.sleepMin, v.sleepMax, "sleepMin");

  if (v.reminders.quietEnabled) {
    if (hhmmToMinutes(v.reminders.quietStart) === null) add("reminders.quietStart", "Choose when quiet hours start.");
    if (hhmmToMinutes(v.reminders.quietEnd) === null) add("reminders.quietEnd", "Choose when quiet hours end.");
  }
  return errors;
}

// ---------------------------------------------------------------- state -> form

type MetricLike = { value: number; unit: string; measuredAt: Date };
type MeasurementLike = { valueCm: number; enteredValue: number; enteredUnit: string; measuredAt: Date };

/** The slice of `getOnboardingState` the form needs (structural, so no Prisma types leak in). */
export interface OnboardingStateLike {
  profile: {
    displayName: string | null;
    birthDate: Date | null;
    heightCm: number | null;
    goals: string[];
    lifestyle: unknown;
    dietPattern: string | null;
    dietNotes: string | null;
    exerciseConsiderations: string | null;
  };
  settings: {
    timezone: string;
    wakeMinute: number | null;
    bedMinute: number | null;
    sleepTargetMinMin: number | null;
    sleepTargetMaxMin: number | null;
    kcalTarget: number | null;
    proteinMinG: number | null;
    proteinMaxG: number | null;
    fatMinG: number | null;
    fatMaxG: number | null;
    fibreTargetG: number | null;
    waterTargetMl: number | null;
    reminderPrefs: unknown;
  };
  latestMetrics: Partial<Record<string, MetricLike>>;
  latestMeasurements: Partial<Record<string, MeasurementLike>>;
}

const asRecord = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const DIET_VALUES: readonly string[] = DIET_OPTIONS.map((o) => o.value);

export function stateToFormValues(state: OnboardingStateLike): FormValues {
  const { profile, settings } = state;
  const tz = settings.timezone || DEFAULT_TIMEZONE;
  const values = emptyValues(tz);
  const life = asRecord(profile.lifestyle);
  const lifeNum = (k: string) => (typeof life[k] === "number" ? String(life[k]) : "");

  values.displayName = profile.displayName ?? "";
  values.birthDate = profile.birthDate ? fromDbDate(profile.birthDate) : "";
  values.heightCm = str(profile.heightCm);
  values.goals = [...profile.goals];
  values.deskHoursMin = lifeNum("deskHoursMin");
  values.deskHoursMax = lifeNum("deskHoursMax");
  values.stepsTypical = lifeNum("stepsTypical");
  values.preferredWorkoutTime = typeof life.preferredWorkoutTime === "string" ? life.preferredWorkoutTime : "";
  values.maxTrainingMin = lifeNum("maxTrainingMin");
  values.pushups = lifeNum("pushups");
  values.pullups = lifeNum("pullups");
  values.easyCardioMin = lifeNum("easyCardioMin");
  values.trainingAvailability = typeof life.trainingAvailability === "string" ? life.trainingAvailability : "";
  values.trainingEquipment = typeof life.trainingEquipment === "string" ? life.trainingEquipment : "";
  values.dietPattern = profile.dietPattern && DIET_VALUES.includes(profile.dietPattern) ? (profile.dietPattern as DietPattern) : "";
  values.dietNotes = profile.dietNotes ?? "";
  values.exerciseConsiderations = profile.exerciseConsiderations ?? "";

  const dates: Date[] = [];
  for (const { key, type } of METRIC_FIELDS) {
    const m = state.latestMetrics[type];
    if (m) {
      values.metrics[key] = String(m.value);
      dates.push(m.measuredAt);
    }
  }
  const stored = MEASUREMENT_FIELDS.map((f) => ({ f, m: state.latestMeasurements[f.site] })).filter(
    (x): x is { f: (typeof MEASUREMENT_FIELDS)[number]; m: MeasurementLike } => !!x.m,
  );
  const unit: LengthUnit = stored[0]?.m.enteredUnit === "in" ? "in" : "cm";
  values.measurementUnit = unit;
  for (const { f, m } of stored) {
    values.measurements[f.key] =
      m.enteredUnit === unit ? String(m.enteredValue) : String(unit === "in" ? cmToIn(m.valueCm) : round1(m.valueCm));
    dates.push(m.measuredAt);
  }
  if (dates.length > 0) {
    const latest = dates.reduce((a, b) => (a.getTime() >= b.getTime() ? a : b));
    values.measuredAt = todayIn(tz, latest);
  }

  values.wake = settings.wakeMinute === null ? "" : minutesToHHMM(settings.wakeMinute);
  values.bed = settings.bedMinute === null ? "" : minutesToHHMM(settings.bedMinute);
  values.sleepMin = settings.sleepTargetMinMin === null ? "" : minutesToHoursText(settings.sleepTargetMinMin);
  values.sleepMax = settings.sleepTargetMaxMin === null ? "" : minutesToHoursText(settings.sleepTargetMaxMin);

  for (const k of NUTRITION_KEYS) values.nutrition[k] = str(settings[k]);

  const prefs = asRecord(settings.reminderPrefs);
  for (const { key } of REMINDER_SWITCHES) values.reminders[key] = prefs[key] === true;
  const quiet = asRecord(prefs.quietHours);
  values.reminders.quietEnabled = quiet.enabled === true;
  values.reminders.quietStart = typeof quiet.startMinute === "number" ? minutesToHHMM(quiet.startMinute) : "";
  values.reminders.quietEnd = typeof quiet.endMinute === "number" ? minutesToHHMM(quiet.endMinute) : "";
  return values;
}

// ---------------------------------------------------------------- draft (sessionStorage)

export interface Draft {
  step: number;
  values: FormValues;
}

/** Overlays a stored draft on `base`, keeping `base` for anything missing or the wrong type. */
export function mergeDraft(base: FormValues, raw: string | null): Draft | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const root = asRecord(parsed);
  const stored = asRecord(root.values);
  if (Object.keys(stored).length === 0) return null;

  const out = { ...base } as Record<string, unknown>;
  for (const [key, baseValue] of Object.entries(base)) {
    const value = stored[key];
    if (value === undefined) continue;
    if (Array.isArray(baseValue)) {
      if (Array.isArray(value) && value.every((x) => typeof x === "string")) out[key] = value;
    } else if (typeof baseValue === "object") {
      const group = asRecord(value);
      const merged: Record<string, unknown> = { ...(baseValue as Record<string, unknown>) };
      for (const [k, bv] of Object.entries(baseValue as Record<string, unknown>)) {
        if (typeof group[k] === typeof bv) merged[k] = group[k];
      }
      out[key] = merged;
    } else if (typeof value === typeof baseValue) {
      out[key] = value;
    }
  }
  const step = typeof root.step === "number" && root.step >= 0 && root.step <= REVIEW_STEP ? Math.floor(root.step) : 0;
  return { step, values: out as unknown as FormValues };
}
