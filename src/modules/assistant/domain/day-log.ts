import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";

export const DAY_LOG_KINDS = ["wake", "water", "breathwork", "yoga", "gym", "run", "mobility", "walk", "meal", "custom"] as const;
export const DAY_LOG_MEALS = ["breakfast", "lunch", "snack", "dinner", "other"] as const;
export const DAY_LOG_MAX_CHARS = 6000;

const nutrition = z.number().min(0).max(12_000);
const item = z.object({
  name: z.string().trim().min(1).max(120),
  kcal: nutrition,
  proteinG: nutrition,
  carbsG: nutrition,
  fatG: nutrition,
});

const exercise = z.object({
  name: z.string().trim().min(1).max(100),
  sets: z.number().int().min(1).max(20),
  reps: z.number().int().min(1).max(1000).nullable(),
  durationSec: z.number().int().min(1).max(10800).nullable(),
  weightKg: z.number().min(0).max(1000).nullable(),
});

const entry = z.object({
  kind: z.enum(DAY_LOG_KINDS),
  title: z.string().trim().min(1).max(100),
  minute: z.number().int().min(0).max(1439).nullable(),
  durationMin: z.number().int().min(1).max(600).nullable(),
  amountMl: z.number().int().min(1).max(3000).nullable(),
  mealType: z.enum(DAY_LOG_MEALS).nullable(),
  food: z.array(item).max(20),
  exercises: z.array(exercise).max(20),
  notes: z.string().trim().max(2000),
});

export const dayLogDraftSchema = z.object({
  date: localDateSchema,
  entries: z.array(entry).max(30),
});

export const reviewedEntrySchema = entry.extend({ id: z.uuid() });
export const reviewedDayLogSchema = z.object({
  date: localDateSchema,
  entries: z.array(reviewedEntrySchema).min(1).max(30),
}).refine((draft) => new Set(draft.entries.map((row) => row.id)).size === draft.entries.length, "Each entry needs its own ID.");

export type ReviewedEntry = z.infer<typeof reviewedEntrySchema>;
export type ReviewedDayLog = z.infer<typeof reviewedDayLogSchema>;

export function asksToLogDay(message: string) {
  return /\b(?:update|log|record|add to|backfill)\b.{0,35}\b(?:timeline|my (?:day|morning)|today[’']?s (?:day|activities))\b/i.test(message)
    && /\b(?:woke|drank|had|ate|did|walked|finished|worked out)\b/i.test(message);
}
