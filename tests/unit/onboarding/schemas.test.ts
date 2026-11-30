import { describe, expect, it } from "vitest";
import { onboardingInputSchema, onboardingPartialSchema } from "@/modules/onboarding/schemas";

const minimal = {
  profile: { displayName: "Alex" },
  routine: { timezone: "Asia/Kolkata" },
};

describe("onboardingInputSchema", () => {
  it("accepts the minimal required steps", () => {
    expect(onboardingInputSchema.safeParse(minimal).success).toBe(true);
  });

  it("requires a display name and a valid timezone", () => {
    expect(onboardingInputSchema.safeParse({ ...minimal, profile: { displayName: " " } }).success).toBe(false);
    expect(onboardingInputSchema.safeParse({ ...minimal, routine: { timezone: "Mars/Olympus" } }).success).toBe(false);
    expect(onboardingInputSchema.safeParse({ profile: minimal.profile }).success).toBe(false);
  });

  it("accepts a full submission", () => {
    const full = {
      profile: {
        displayName: "Alex",
        birthDate: "1990-01-15",
        heightCm: 175,
        goals: ["Strength"],
        lifestyle: { deskHoursMin: 6, deskHoursMax: 8, stepsTypical: 6000, preferredWorkoutTime: "morning", maxTrainingMin: 90 },
        dietPattern: "vegetarian",
        dietNotes: null,
        exerciseConsiderations: "none",
      },
      body: {
        measuredAt: "2026-12-01",
        source: "manual",
        metrics: { weightKg: 75, bodyFatPct: 20, restingHrBpm: 60, vo2max: 40 },
        measurements: { unit: "in", waistNavel: 33.5, chest: 38 },
      },
      routine: { timezone: "Asia/Kolkata", wakeMinute: 300, bedMinute: 1320, sleepTargetMinMin: 420, sleepTargetMaxMin: 480 },
      nutrition: { kcalTarget: 2200, proteinMinG: 110, proteinMaxG: 140, waterTargetMl: 2500 },
      training: { acceptDefaultTemplates: true },
      reminders: { water: true, wakeReminderMinute: 295 },
    };
    expect(onboardingInputSchema.safeParse(full).success).toBe(true);
  });

  it("rejects out-of-range values", () => {
    const bad = (patch: object) => onboardingInputSchema.safeParse({ ...minimal, ...patch }).success;
    expect(bad({ profile: { displayName: "A", heightCm: 20 } })).toBe(false);
    expect(bad({ profile: { displayName: "A", birthDate: "1990-02-30" } })).toBe(false);
    expect(bad({ body: { metrics: { weightKg: -5 } } })).toBe(false);
    expect(bad({ body: { measurements: { unit: "m", chest: 90 } } })).toBe(false);
    expect(bad({ nutrition: { kcalTarget: 99_999 } })).toBe(false);
    expect(bad({ routine: { timezone: "UTC", wakeMinute: 5000 } })).toBe(false);
  });

  it("treats null as 'clear' and undefined as 'leave as is'", () => {
    const parsed = onboardingInputSchema.parse({
      ...minimal,
      profile: { displayName: "Alex", heightCm: null },
    });
    expect(parsed.profile.heightCm).toBeNull();
    expect(parsed.profile.goals).toBeUndefined();
  });
});

describe("onboardingPartialSchema", () => {
  it("accepts an empty object and partial steps (seed file shape)", () => {
    expect(onboardingPartialSchema.safeParse({}).success).toBe(true);
    expect(
      onboardingPartialSchema.safeParse({ profile: { heightCm: 170 }, routine: { wakeMinute: 300 } }).success,
    ).toBe(true);
  });

  it("still validates what is present", () => {
    expect(onboardingPartialSchema.safeParse({ profile: { heightCm: 5 } }).success).toBe(false);
    expect(onboardingPartialSchema.safeParse({ routine: { timezone: "nope" } }).success).toBe(false);
  });

  it("the committed example file parses", async () => {
    const example = (await import("../../../prisma/seed/personal.example.json")).default;
    expect(onboardingPartialSchema.safeParse(example).success).toBe(true);
  });
});
