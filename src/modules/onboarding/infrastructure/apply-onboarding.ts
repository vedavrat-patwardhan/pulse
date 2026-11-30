import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { plannedToInstant, todayIn } from "@/lib/time";
import { ensureDefaultTemplates } from "@/modules/routine/infrastructure/routine-repository";
import type { OnboardingPartial } from "../schemas";

// No `server-only` / `@/lib/db` imports here on purpose: the personal seed script
// (prisma/seed/personal.ts) runs this outside Next with its own Prisma client.

type Tx = Prisma.TransactionClient;

export type ApplyOptions = {
  /** `source` stamped on the HealthMetric / BodyMeasurement rows written. */
  source: string;
  /** Set `onboardedAt` (when not already set). */
  markOnboarded: boolean;
  createDefaultTemplates: boolean;
  now: Date;
};

type MetricDef = {
  key: keyof NonNullable<NonNullable<OnboardingPartial["body"]>["metrics"]>;
  type: Prisma.HealthMetricCreateInput["type"];
  unit: string;
};

const METRICS: MetricDef[] = [
  { key: "weightKg", type: "weight", unit: "kg" },
  { key: "bodyFatPct", type: "body_fat_pct", unit: "%" },
  { key: "fatMassKg", type: "fat_mass", unit: "kg" },
  { key: "skeletalMuscleMassKg", type: "skeletal_muscle_mass", unit: "kg" },
  { key: "bodyWaterKg", type: "body_water", unit: "kg" },
  { key: "bmrKcal", type: "bmr", unit: "kcal" },
  { key: "restingHrBpm", type: "resting_hr", unit: "bpm" },
  { key: "vo2max", type: "vo2max", unit: "ml/kg/min" },
];

type SiteDef = {
  key: Exclude<keyof NonNullable<NonNullable<OnboardingPartial["body"]>["measurements"]>, "unit">;
  site: Prisma.BodyMeasurementCreateInput["site"];
};

const SITES: SiteDef[] = [
  { key: "waistNavel", site: "waist_navel" },
  { key: "waistNarrowest", site: "waist_narrowest" },
  { key: "chest", site: "chest" },
  { key: "hips", site: "hips" },
  { key: "thigh", site: "thigh" },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Drops `undefined` keys so Prisma leaves those columns untouched. */
function defined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function assertRange(label: string, min: number | null | undefined, max: number | null | undefined) {
  if (min != null && max != null && min > max) throw new InvalidInputError(`${label}: minimum can't exceed maximum.`);
}

/**
 * Writes onboarding data (full or partial) in the caller's transaction: profile, settings
 * (+ TargetHistory effective today), body metrics/measurements and, optionally, the default
 * routine templates. Re-running updates in place: metrics are upserted on a deterministic
 * externalId, the day's TargetHistory row is updated, templates are only created once.
 */
export async function applyOnboardingData(
  tx: Tx,
  userId: string,
  data: OnboardingPartial,
  opts: ApplyOptions,
): Promise<{ onboardedAt: Date | null; timezone: string }> {
  const [profileBefore, settingsBefore] = await Promise.all([
    tx.userProfile.findUnique({ where: { id: userId } }),
    tx.userSettings.findUnique({ where: { userId } }),
  ]);
  if (!profileBefore || !settingsBefore) throw new NotFoundError("UserProfile");

  const { profile, routine, nutrition, body } = data;
  assertRange("Protein", nutrition?.proteinMinG, nutrition?.proteinMaxG);
  assertRange("Fat", nutrition?.fatMinG, nutrition?.fatMaxG);
  assertRange("Sleep target", routine?.sleepTargetMinMin, routine?.sleepTargetMaxMin);

  const timezone = routine?.timezone ?? settingsBefore.timezone;
  const today = todayIn(timezone, opts.now);

  // --- profile
  const lifestyle = profile?.lifestyle
    ? { ...((profileBefore.lifestyle as Record<string, unknown> | null) ?? {}), ...defined(profile.lifestyle) }
    : undefined;
  const profileAfter = await tx.userProfile.update({
    where: { id: userId },
    data: {
      ...defined({
        displayName: profile?.displayName,
        birthDate: profile?.birthDate === undefined ? undefined : profile.birthDate === null ? null : toDbDate(profile.birthDate),
        heightCm: profile?.heightCm,
        sex: profile?.sex,
        goals: profile?.goals,
        lifestyle: lifestyle as Prisma.InputJsonValue | undefined,
        dietPattern: profile?.dietPattern,
        dietNotes: profile?.dietNotes,
        exerciseConsiderations: profile?.exerciseConsiderations,
      }),
      ...(opts.markOnboarded && !profileBefore.onboardedAt ? { onboardedAt: opts.now } : {}),
      version: { increment: 1 },
    },
  });
  await writeAudit(tx, {
    userId,
    entity: "user_profile",
    entityId: userId,
    action: "update",
    before: profileBefore,
    after: profileAfter,
    actor: "user",
  });

  // --- settings
  const settingsPatch = defined({
    timezone: routine?.timezone,
    wakeMinute: routine?.wakeMinute,
    bedMinute: routine?.bedMinute,
    sleepTargetMinMin: routine?.sleepTargetMinMin,
    sleepTargetMaxMin: routine?.sleepTargetMaxMin,
    kcalTarget: nutrition?.kcalTarget,
    proteinMinG: nutrition?.proteinMinG,
    proteinMaxG: nutrition?.proteinMaxG,
    fatMinG: nutrition?.fatMinG,
    fatMaxG: nutrition?.fatMaxG,
    fibreTargetG: nutrition?.fibreTargetG,
    waterTargetMl: nutrition?.waterTargetMl,
  });
  const targetsChanged = Object.keys(settingsPatch).some((k) => k !== "timezone");
  const settingsAfter = await tx.userSettings.update({
    where: { userId },
    data: {
      ...settingsPatch,
      ...(data.reminders ? { reminderPrefs: data.reminders as Prisma.InputJsonValue } : {}),
      version: { increment: 1 },
    },
  });
  await writeAudit(tx, {
    userId,
    entity: "user_settings",
    entityId: settingsAfter.id,
    action: "update",
    before: settingsBefore,
    after: settingsAfter,
    actor: "user",
  });

  // --- target history: one row per effective date, updated in place on re-run
  if (targetsChanged) {
    const snapshot = {
      kcalTarget: settingsAfter.kcalTarget,
      proteinMinG: settingsAfter.proteinMinG,
      proteinMaxG: settingsAfter.proteinMaxG,
      fatMinG: settingsAfter.fatMinG,
      fatMaxG: settingsAfter.fatMaxG,
      fibreTargetG: settingsAfter.fibreTargetG,
      waterTargetMl: settingsAfter.waterTargetMl,
      sleepTargetMinMin: settingsAfter.sleepTargetMinMin,
      sleepTargetMaxMin: settingsAfter.sleepTargetMaxMin,
      wakeMinute: settingsAfter.wakeMinute,
      bedMinute: settingsAfter.bedMinute,
    };
    const effectiveFrom = toDbDate(today);
    const existing = await tx.targetHistory.findFirst({ where: { userId, effectiveFrom } });
    if (existing) {
      await tx.targetHistory.updateMany({ where: { id: existing.id, userId }, data: { snapshot } });
    } else {
      await tx.targetHistory.create({ data: { userId, effectiveFrom, snapshot } });
    }
  }

  // --- body metrics & measurements
  const date = body?.measuredAt ?? today;
  const measuredAt = date === today ? opts.now : plannedToInstant(date, 12 * 60, timezone);

  for (const def of METRICS) {
    const value = body?.metrics?.[def.key];
    if (value === null || value === undefined) continue;
    const externalId = `onboarding:${def.type}:${date}`;
    await tx.healthMetric.upsert({
      where: { userId_source_externalId: { userId, source: opts.source, externalId } },
      create: { id: uuidv7(), userId, type: def.type, value, unit: def.unit, measuredAt, source: opts.source, externalId },
      update: { value, unit: def.unit, measuredAt, deletedAt: null, version: { increment: 1 } },
    });
  }

  const measurements = body?.measurements;
  if (measurements) {
    for (const def of SITES) {
      const entered = measurements[def.key];
      if (entered === null || entered === undefined) continue;
      const valueCm = round2(measurements.unit === "in" ? entered * 2.54 : entered);
      const externalId = `onboarding:${def.site}:${date}`;
      const fields = { valueCm, enteredValue: entered, enteredUnit: measurements.unit, measuredAt };
      await tx.bodyMeasurement.upsert({
        where: { userId_source_externalId: { userId, source: opts.source, externalId } },
        create: { id: uuidv7(), userId, site: def.site, source: opts.source, externalId, ...fields },
        update: { ...fields, deletedAt: null, version: { increment: 1 } },
      });
    }
  }

  if (opts.createDefaultTemplates) await ensureDefaultTemplates(tx, userId);

  return { onboardedAt: profileAfter.onboardedAt, timezone: settingsAfter.timezone };
}
