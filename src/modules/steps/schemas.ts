import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";

export const upsertStepsSchema = z.object({
  localDate: localDateSchema,
  steps: z.number().int().min(0).max(200_000),
  activeMinutes: z.number().int().min(0).max(1440).nullish(),
  walkingMinutes: z.number().int().min(0).max(1440).nullish(),
  source: z.string().trim().min(1).max(60).default("manual"),
  baseVersion: z.number().int().min(1).optional(),
});
export type UpsertStepsInput = z.input<typeof upsertStepsSchema>;

export const deleteStepsSchema = z.object({
  localDate: localDateSchema,
  source: z.string().trim().min(1).max(60).default("manual"),
});
export type DeleteStepsInput = z.input<typeof deleteStepsSchema>;

export const stepsRangeSchema = z.object({ from: localDateSchema, to: localDateSchema });
export type StepsRangeInput = z.input<typeof stepsRangeSchema>;
