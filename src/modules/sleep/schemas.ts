import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";

const uuid = z.uuid();
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 22:30");

/** "22:30" -> minutes since local midnight. */
export function parseHHMM(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * Either local clock times (`bedtime`, `onset`, `wake` as "HH:MM", interpreted in the user's
 * timezone around `wakeDate`) or exact instants (`bedtimeAt`, `onsetAt`, `wakeAt`).
 */
export const upsertSleepLogSchema = z
  .object({
    id: uuid,
    wakeDate: localDateSchema,
    bedtime: hhmm.optional(),
    onset: hhmm.nullish(),
    wake: hhmm.optional(),
    bedtimeAt: z.coerce.date().optional(),
    onsetAt: z.coerce.date().nullish(),
    wakeAt: z.coerce.date().optional(),
    awakenings: z.number().int().min(0).max(50).nullish(),
    quality: z.number().int().min(1).max(5).nullish(),
    notes: z.string().trim().max(1000).nullish(),
    baseVersion: z.number().int().min(1).optional(),
  })
  .refine((v) => (v.bedtime && v.wake) || (v.bedtimeAt && v.wakeAt), {
    message: "Provide bedtime and wake time",
    path: ["bedtime"],
  });
export type UpsertSleepLogInput = z.input<typeof upsertSleepLogSchema>;

export const deleteSleepLogSchema = z.object({ id: uuid, baseVersion: z.number().int().min(1).optional() });
export type DeleteSleepLogInput = z.input<typeof deleteSleepLogSchema>;

export const sleepRangeSchema = z.object({ from: localDateSchema, to: localDateSchema });
export type SleepRangeInput = z.input<typeof sleepRangeSchema>;
