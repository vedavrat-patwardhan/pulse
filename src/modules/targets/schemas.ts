import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { settingsPatchSchema } from "@/modules/profile/application/settings-schema";

export const TARGET_KEYS = [
  "kcalTarget", "proteinMinG", "proteinMaxG", "fatMinG", "fatMaxG", "fibreTargetG", "waterTargetMl",
  "stepsTarget", "sleepTargetMinMin", "sleepTargetMaxMin", "wakeMinute", "bedMinute",
] as const;

export const targetsPatchSchema = settingsPatchSchema.pick({
  kcalTarget: true, proteinMinG: true, proteinMaxG: true, fatMinG: true, fatMaxG: true, fibreTargetG: true,
  waterTargetMl: true, stepsTarget: true, sleepTargetMinMin: true, sleepTargetMaxMin: true, wakeMinute: true, bedMinute: true,
});

export const setTargetsSchema = z.object({
  /** Local date the new targets apply from (today or earlier). */
  effectiveFrom: localDateSchema,
  baseVersion: z.number().int().min(1),
  targets: targetsPatchSchema,
});
export type SetTargetsInput = z.input<typeof setTargetsSchema>;
