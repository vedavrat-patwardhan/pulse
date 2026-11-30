import { describe, expect, it } from "vitest";
import {
  ageFromBirthDate,
  bedMinuteFrom,
  cmToIn,
  convertLength,
  emptyValues,
  fieldFromPath,
  formatDuration,
  hhmmToMinutes,
  inToCm,
  mergeDraft,
  parseServerError,
  stateToFormValues,
  stepOfField,
  timeInBedMinutes,
  toOnboardingInput,
  validateValues,
  type OnboardingStateLike,
} from "@/components/pulse/onboarding/form-model";
import { weeklyPreview } from "@/components/pulse/onboarding/training-preview";
import { onboardingInputSchema } from "@/modules/onboarding/schemas";

const valid = () => ({ ...emptyValues("Asia/Kolkata"), displayName: "Alex" });

describe("length units", () => {
  it("converts cm <-> in to one decimal", () => {
    expect(cmToIn(100)).toBe(39.4);
    expect(inToCm(30)).toBe(76.2);
    expect(convertLength("100", "cm", "in")).toBe("39.4");
    expect(convertLength("39.4", "in", "cm")).toBe("100.1");
  });
  it("leaves blank and non-numeric text alone", () => {
    expect(convertLength("", "cm", "in")).toBe("");
    expect(convertLength("abc", "cm", "in")).toBe("abc");
    expect(convertLength("80", "cm", "cm")).toBe("80");
  });
});

describe("time of day", () => {
  it("parses HH:MM", () => {
    expect(hhmmToMinutes("06:30")).toBe(390);
    expect(hhmmToMinutes("00:00")).toBe(0);
    expect(hhmmToMinutes("24:00")).toBeNull();
    expect(hhmmToMinutes("")).toBeNull();
  });
  it("maps a bedtime after midnight to a minute >= 1440 only", () => {
    expect(bedMinuteFrom(360, 22 * 60 + 30)).toBe(1350);
    expect(bedMinuteFrom(360, 30)).toBe(1470);
    expect(bedMinuteFrom(null, 30)).toBe(1470);
    expect(bedMinuteFrom(null, 22 * 60)).toBe(1320);
  });
  it("computes time in bed", () => {
    expect(timeInBedMinutes(330, 22 * 60 + 30)).toBe(420);
    expect(timeInBedMinutes(360, 1470)).toBe(330);
    expect(timeInBedMinutes(null, 1320)).toBeNull();
  });
  it("formats durations", () => {
    expect(formatDuration(465)).toBe("7h 45m");
    expect(formatDuration(480)).toBe("8h");
    expect(formatDuration(45)).toBe("45m");
  });
});

describe("age", () => {
  it("counts whole years", () => {
    expect(ageFromBirthDate("1990-06-15", "2026-06-14")).toBe(35);
    expect(ageFromBirthDate("1990-06-15", "2026-06-15")).toBe(36);
    expect(ageFromBirthDate("2030-01-01", "2026-01-01")).toBeNull();
    expect(ageFromBirthDate("nope", "2026-01-01")).toBeNull();
  });
});

describe("toOnboardingInput", () => {
  it("produces input the domain schema accepts and omits an empty body", () => {
    const input = toOnboardingInput(valid());
    expect(onboardingInputSchema.safeParse(input).success).toBe(true);
    expect(input.body).toBeUndefined();
  });
  it("maps units, minutes and after-midnight bedtime", () => {
    const v = valid();
    v.measurementUnit = "in";
    v.measurements.waistNavel = "32";
    v.metrics.weightKg = "70.5";
    v.wake = "06:00";
    v.bed = "00:30";
    v.sleepMin = "7.25";
    v.sleepMax = "8";
    v.reminders.water = true;
    const input = toOnboardingInput(v);
    expect(input.routine).toMatchObject({ wakeMinute: 360, bedMinute: 1470, sleepTargetMinMin: 435, sleepTargetMaxMin: 480 });
    expect(input.body?.measurements).toEqual({ unit: "in", waistNavel: 32 });
    expect(input.body?.metrics).toEqual({ weightKg: 70.5 });
    expect(input.reminders).toMatchObject({ water: true, wake: false, quietHours: { enabled: false } });
    expect(onboardingInputSchema.safeParse(input).success).toBe(true);
  });
});

describe("validateValues", () => {
  it("is clean for the minimal valid form", () => {
    expect(validateValues(valid())).toEqual({});
  });
  it("requires a name", () => {
    expect(validateValues({ ...valid(), displayName: "  " }).displayName).toBeTruthy();
  });
  it("maps range and number errors to fields", () => {
    const v = valid();
    v.heightCm = "10";
    v.stepsTypical = "7.5";
    v.metrics.weightKg = "abc";
    v.measurements.chest = "0";
    const e = validateValues(v);
    expect(e.heightCm).toMatch(/at least 50/);
    expect(e.stepsTypical).toBeTruthy();
    expect(e["metrics.weightKg"]).toBe("Enter a number.");
    expect(e["measurements.chest"]).toBeTruthy();
  });
  it("checks min/max ordering and quiet hours", () => {
    const v = valid();
    v.nutrition.proteinMinG = "150";
    v.nutrition.proteinMaxG = "100";
    v.sleepMin = "9";
    v.sleepMax = "7";
    v.reminders.quietEnabled = true;
    const e = validateValues(v);
    expect(e["nutrition.proteinMinG"]).toBeTruthy();
    expect(e.sleepMin).toBeTruthy();
    expect(e["reminders.quietStart"]).toBeTruthy();
    expect(e["reminders.quietEnd"]).toBeTruthy();
    v.reminders.quietStart = "00:00";
    v.reminders.quietEnd = "06:00";
    expect(validateValues(v)["reminders.quietStart"]).toBeUndefined();
  });
});

describe("paths", () => {
  it("maps schema paths to form fields", () => {
    expect(fieldFromPath(["profile", "displayName"])).toBe("displayName");
    expect(fieldFromPath(["profile", "lifestyle", "deskHoursMin"])).toBe("deskHoursMin");
    expect(fieldFromPath(["profile", "goals", 2])).toBe("goals");
    expect(fieldFromPath(["body", "metrics", "weightKg"])).toBe("metrics.weightKg");
    expect(fieldFromPath(["body", "measurements", "unit"])).toBe("measurementUnit");
    expect(fieldFromPath(["routine", "bedMinute"])).toBe("bed");
    expect(fieldFromPath(["nutrition", "kcalTarget"])).toBe("nutrition.kcalTarget");
    expect(fieldFromPath(["reminders"])).toBe("_form");
  });
  it("finds the step that owns a field", () => {
    expect(stepOfField("displayName")).toBe(0);
    expect(stepOfField("metrics.weightKg")).toBe(1);
    expect(stepOfField("bed")).toBe(2);
    expect(stepOfField("nutrition.kcalTarget")).toBe(3);
    expect(stepOfField("reminders.quietStart")).toBe(5);
    expect(stepOfField("nope")).toBe(-1);
  });
  it("parses the server action's first-issue message", () => {
    expect(parseServerError("profile.displayName: Too small")).toEqual({ field: "displayName", message: "Too small" });
    expect(parseServerError("nutrition.proteinMinG: Too big")?.field).toBe("nutrition.proteinMinG");
    expect(parseServerError("Protein: minimum can't exceed maximum.")).toBeNull();
    expect(parseServerError("Something went wrong. Please try again.")).toBeNull();
  });
});

describe("stateToFormValues", () => {
  const state: OnboardingStateLike = {
    profile: {
      displayName: "Alex",
      birthDate: new Date("1990-06-15T00:00:00.000Z"),
      heightCm: 175,
      goals: ["Build strength"],
      lifestyle: { deskHoursMin: 6, deskHoursMax: 8, preferredWorkoutTime: "morning" },
      dietPattern: "vegetarian",
      dietNotes: null,
      exerciseConsiderations: "flat feet",
    },
    settings: {
      timezone: "Asia/Kolkata",
      wakeMinute: 330,
      bedMinute: 1470,
      sleepTargetMinMin: 450,
      sleepTargetMaxMin: null,
      kcalTarget: 2200,
      proteinMinG: null,
      proteinMaxG: null,
      fatMinG: null,
      fatMaxG: null,
      fibreTargetG: null,
      waterTargetMl: 2500,
      reminderPrefs: { water: true, quietHours: { enabled: true, startMinute: 1380, endMinute: 360 } },
    },
    latestMetrics: { weight: { value: 70.5, unit: "kg", measuredAt: new Date("2026-11-20T06:00:00.000Z") } },
    latestMeasurements: {
      waist_navel: { valueCm: 81.28, enteredValue: 32, enteredUnit: "in", measuredAt: new Date("2026-11-20T06:00:00.000Z") },
      chest: { valueCm: 100, enteredValue: 100, enteredUnit: "cm", measuredAt: new Date("2026-11-20T06:00:00.000Z") },
    },
  };

  it("pre-fills from state and leaves nulls empty", () => {
    const v = stateToFormValues(state);
    expect(v).toMatchObject({
      displayName: "Alex",
      birthDate: "1990-06-15",
      heightCm: "175",
      deskHoursMin: "6",
      stepsTypical: "",
      dietPattern: "vegetarian",
      dietNotes: "",
      wake: "05:30",
      bed: "00:30",
      sleepMin: "7.5",
      sleepMax: "",
      measuredAt: "2026-11-20",
    });
    expect(v.metrics.weightKg).toBe("70.5");
    expect(v.metrics.bodyFatPct).toBe("");
    expect(v.nutrition.kcalTarget).toBe("2200");
    expect(v.nutrition.proteinMinG).toBe("");
    expect(v.reminders).toMatchObject({ water: true, wake: false, quietEnabled: true, quietStart: "23:00", quietEnd: "06:00" });
  });
  it("uses the first stored unit and converts the rest", () => {
    const v = stateToFormValues(state);
    expect(v.measurementUnit).toBe("in");
    expect(v.measurements.waistNavel).toBe("32");
    expect(v.measurements.chest).toBe("39.4");
  });
  it("round-trips to valid domain input", () => {
    const input = toOnboardingInput(stateToFormValues(state));
    expect(onboardingInputSchema.safeParse(input).success).toBe(true);
    expect(input.routine.bedMinute).toBe(1470);
  });
});

describe("mergeDraft", () => {
  const base = emptyValues();
  it("ignores bad input", () => {
    expect(mergeDraft(base, null)).toBeNull();
    expect(mergeDraft(base, "not json")).toBeNull();
    expect(mergeDraft(base, "{}")).toBeNull();
  });
  it("overlays typed values and keeps the base for the rest", () => {
    const raw = JSON.stringify({ step: 2, values: { displayName: "Sam", goals: ["Run a 5K"], metrics: { weightKg: "70", bogus: "x" }, heightCm: 5 } });
    const draft = mergeDraft(base, raw);
    expect(draft?.step).toBe(2);
    expect(draft?.values.displayName).toBe("Sam");
    expect(draft?.values.goals).toEqual(["Run a 5K"]);
    expect(draft?.values.metrics.weightKg).toBe("70");
    expect(draft?.values.metrics.bodyFatPct).toBe("");
    expect(draft?.values.heightCm).toBe("");
    expect(draft?.values.timezone).toBe(base.timezone);
  });
});

describe("weeklyPreview", () => {
  it("matches the default week", () => {
    expect(weeklyPreview().map((d) => `${d.dayLabel} ${d.title}`)).toEqual([
      "Mon Gym A",
      "Tue Easy run",
      "Wed Gym B",
      "Thu Easy run",
      "Fri Gym C",
      "Sat Yoga & recovery",
      "Sun Rest",
    ]);
  });
});
