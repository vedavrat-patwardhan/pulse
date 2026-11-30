import { z } from "zod";

const minuteOfDay = z.number().int().min(0).max(2879);
const target = z.number().int().min(0).nullable();

const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Unknown IANA timezone");

/** Editable settings fields. Strict: unknown keys (userId, version, ...) are rejected. */
export const settingsPatchSchema = z
  .object({
    timezone,
    unitPrefs: z.object({ length: z.enum(["in", "cm"]), weight: z.enum(["kg"]) }),
    weekStartsOn: z.number().int().min(0).max(6),
    kcalTarget: z.number().int().min(0).max(10000).nullable(),
    proteinMinG: target,
    proteinMaxG: target,
    fatMinG: target,
    fatMaxG: target,
    fibreTargetG: target,
    waterTargetMl: target,
    stepsTarget: target,
    sleepTargetMinMin: z.number().int().min(0).max(1440).nullable(),
    sleepTargetMaxMin: z.number().int().min(0).max(1440).nullable(),
    wakeMinute: minuteOfDay.nullable(),
    bedMinute: minuteOfDay.nullable(),
    quietHoursStartMinute: minuteOfDay.nullable(),
    quietHoursEndMinute: minuteOfDay.nullable(),
  })
  .partial()
  .strict();

export const updateSettingsInputSchema = z
  .object({
    baseVersion: z.number().int().min(1),
    patch: settingsPatchSchema,
  })
  .strict();

export type UpdateSettingsInput = z.input<typeof updateSettingsInputSchema>;
