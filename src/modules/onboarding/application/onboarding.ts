import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { applyOnboardingData } from "../infrastructure/apply-onboarding";
import { onboardingInputSchema, type OnboardingInput } from "../schemas";

export type LatestMetric = { value: number; unit: string; measuredAt: Date };
export type LatestMeasurement = { valueCm: number; enteredValue: number; enteredUnit: string; measuredAt: Date };

/** Everything the onboarding form needs to pre-fill (profile, settings, latest body readings). */
export async function getOnboardingState(ctx: Ctx) {
  const [profile, settings, metrics, measurements] = await Promise.all([
    db.userProfile.findUnique({ where: { id: ctx.userId } }),
    db.userSettings.findUnique({ where: { userId: ctx.userId } }),
    db.healthMetric.findMany({
      where: { userId: ctx.userId, deletedAt: null },
      orderBy: [{ type: "asc" }, { measuredAt: "desc" }],
      distinct: ["type"],
    }),
    db.bodyMeasurement.findMany({
      where: { userId: ctx.userId, deletedAt: null },
      orderBy: [{ site: "asc" }, { measuredAt: "desc" }],
      distinct: ["site"],
    }),
  ]);
  if (!profile || !settings) throw new NotFoundError("UserProfile");

  const latestMetrics: Partial<Record<(typeof metrics)[number]["type"], LatestMetric>> = {};
  for (const m of metrics) latestMetrics[m.type] = { value: m.value, unit: m.unit, measuredAt: m.measuredAt };

  const latestMeasurements: Partial<Record<(typeof measurements)[number]["site"], LatestMeasurement>> = {};
  for (const m of measurements) {
    latestMeasurements[m.site] = {
      valueCm: m.valueCm,
      enteredValue: m.enteredValue,
      enteredUnit: m.enteredUnit,
      measuredAt: m.measuredAt,
    };
  }

  return {
    onboarded: profile.onboardedAt !== null,
    profile,
    settings,
    latestMetrics,
    latestMeasurements,
  };
}

/**
 * Finishes onboarding in one transaction. Safe to re-run: it updates the profile/settings
 * and body rows in place and never duplicates the default templates.
 */
export async function completeOnboarding(ctx: Ctx, rawInput: OnboardingInput) {
  const input = onboardingInputSchema.parse(rawInput);
  return db.$transaction(
    (tx) =>
      applyOnboardingData(tx, ctx.userId, input, {
        source: input.body?.source ?? "manual",
        markOnboarded: true,
        createDefaultTemplates: input.training?.acceptDefaultTemplates ?? true,
        now: new Date(),
      }),
    { timeout: 20_000, maxWait: 10_000 },
  );
}
