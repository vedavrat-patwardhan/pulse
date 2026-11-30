import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping onboarding tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("onboarding module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let o: typeof import("@/modules/onboarding");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  const input = {
    profile: { displayName: "Alex", heightCm: 175, goals: ["Strength"], lifestyle: { maxTrainingMin: 90 } },
    body: {
      measuredAt: "2026-12-01",
      metrics: { weightKg: 75, bodyFatPct: 20 },
      measurements: { unit: "in" as const, waistNavel: 33, hips: 38 },
    },
    routine: { timezone: "Asia/Kolkata", wakeMinute: 300, bedMinute: 1320, sleepTargetMinMin: 420, sleepTargetMaxMin: 480 },
    nutrition: { kcalTarget: 2200, proteinMinG: 110, proteinMaxG: 140, waterTargetMl: 2500 },
    reminders: { water: true },
  };

  beforeAll(async () => {
    t = await createTestUsers(2);
    o = await import("@/modules/onboarding");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("starts not onboarded", async () => {
    expect((await o.getOnboardingState(A)).onboarded).toBe(false);
  });

  it("completeOnboarding writes profile, settings, target history, metrics and templates", async () => {
    const r = await o.completeOnboarding(A, input);
    expect(r.onboardedAt).not.toBeNull();

    const state = await o.getOnboardingState(A);
    expect(state.onboarded).toBe(true);
    expect(state.profile).toMatchObject({ displayName: "Alex", heightCm: 175 });
    expect(state.settings).toMatchObject({ kcalTarget: 2200, wakeMinute: 300, reminderPrefs: { water: true } });
    expect(state.latestMetrics.weight).toMatchObject({ value: 75, unit: "kg" });
    expect(state.latestMeasurements.waist_navel).toMatchObject({ enteredValue: 33, enteredUnit: "in", valueCm: 83.82 });

    expect(await t.db.targetHistory.count({ where: { userId: A.userId } })).toBe(1);
    expect(await t.db.routineTemplate.count({ where: { userId: A.userId } })).toBe(4);
  });

  it("re-running updates in place without duplicating templates, metrics or target history", async () => {
    const first = (await o.getOnboardingState(A)).profile.onboardedAt;
    await o.completeOnboarding(A, {
      ...input,
      body: { ...input.body, metrics: { weightKg: 74.5 } },
      nutrition: { ...input.nutrition, kcalTarget: 2300 },
    });
    expect(await t.db.routineTemplate.count({ where: { userId: A.userId } })).toBe(4);
    expect(await t.db.healthMetric.count({ where: { userId: A.userId, type: "weight" } })).toBe(1);
    expect(await t.db.targetHistory.count({ where: { userId: A.userId } })).toBe(1);
    const state = await o.getOnboardingState(A);
    expect(state.latestMetrics.weight?.value).toBe(74.5);
    expect(state.settings.kcalTarget).toBe(2300);
    expect(state.profile.onboardedAt).toEqual(first);
  });

  it("rejects inconsistent ranges and is isolated per user", async () => {
    await expect(
      o.completeOnboarding(B, { ...input, nutrition: { proteinMinG: 200, proteinMaxG: 100 } }),
    ).rejects.toThrow();
    const stateB = await o.getOnboardingState(B);
    expect(stateB.onboarded).toBe(false);
    expect(stateB.latestMetrics).toEqual({});
    expect(await t.db.routineTemplate.count({ where: { userId: B.userId } })).toBe(0);
  });
});
