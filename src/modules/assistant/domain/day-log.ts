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
  restSec: z.number().int().min(0).max(3600).nullable().optional(),
});

const entry = z.object({
  kind: z.enum(DAY_LOG_KINDS),
  title: z.string().trim().min(1).max(100),
  minute: z.number().int().min(0).max(1439).nullable(),
  durationMin: z.number().int().min(1).max(600).nullable(),
  distanceM: z.number().min(1).max(1_000_000).nullable().optional(),
  amountMl: z.number().int().min(1).max(3000).nullable(),
  mealType: z.enum(DAY_LOG_MEALS).nullable(),
  food: z.array(item).max(20),
  exercises: z.array(exercise).max(20),
  notes: z.string().trim().max(2000),
});

export const dayLogDraftSchema = z.object({
  date: localDateSchema,
  entries: z.array(entry).max(30),
  pauseProgramme: z.object({ weeks: z.number().int().min(1).max(52).nullable() }).nullable(),
  questions: z.array(z.string().trim().min(1).max(280)).max(6),
});

export const reviewedEntrySchema = entry.extend({ id: z.uuid() });
export const reviewedDayLogSchema = z.object({
  date: localDateSchema,
  entries: z.array(reviewedEntrySchema).min(1).max(30),
}).refine((draft) => new Set(draft.entries.map((row) => row.id)).size === draft.entries.length, "Each entry needs its own ID.");

export type ReviewedEntry = z.infer<typeof reviewedEntrySchema>;
export type ReviewedDayLog = z.infer<typeof reviewedDayLogSchema>;

export function asksToLogDay(message: string) {
  const completed = /\b(?:woke|dr[au]nk|had|ate|did|walked|ran|finished|worked out|started|completed|lifted)\b/i.test(message);
  const workoutReport = /\b(?:sets?|reps?|repetitions?|goblet|push.?ups?|squats?|pranayam[a]?|yoga|exercises?)\b/i.test(message);
  const diary = /\b(?:update|log|record|add to|backfill)\b.{0,45}\b(?:timeline|my (?:day|morning|workout)|today[’']?s (?:day|activities|workout))\b/i.test(message);
  const programmeChange = /\b(?:remove|pause|stop|suspend|take.{0,20}off)\b[\s\S]{0,115}\b(?:programme|program|training plan|workout plan|\d{1,2}[ -]weeks?)\b/i.test(message);
  const multipleEvents = /\b(?:then|afterwards|followed by|also|and (?:I )?(?:drank|drunk|ate|walked|did))\b/i.test(message) && /\b(?:water|walk(?:ed|ing)?|lunch|breakfast|dinner|workout|gym|yoga)\b/i.test(message);
  const adjustToday = /\bskip(?:ped|ping)?\s+(?:all|the|my|today|morning)\b|\b(?:move|reschedule)\s+(?:my|the|today)\b/i.test(message);
  const detailedDiary = diary && message.length >= 180;
  return programmeChange || (!adjustToday && completed && (detailedDiary || (workoutReport && (multipleEvents || message.length >= 75))));
}
