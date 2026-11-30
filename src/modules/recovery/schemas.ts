import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { PAIN_AREAS } from "./domain/pain";

const uuid = z.uuid();
const scale = z.number().int().min(1).max(5).nullish();
const baseVersion = z.number().int().min(1).optional();

export const saveCheckInSchema = z.object({
  localDate: localDateSchema,
  energy: scale,
  mood: scale,
  stress: scale,
  soreness: scale,
  fatigue: scale,
  motivation: scale,
  recovery: scale,
  notes: z.string().trim().max(1000).nullish(),
  baseVersion,
});
export type SaveCheckInInput = z.input<typeof saveCheckInSchema>;

export const checkInRangeSchema = z.object({ from: localDateSchema, to: localDateSchema });
export type CheckInRangeInput = z.input<typeof checkInRangeSchema>;

export const PAIN_SIDES = ["left", "right", "both", "na"] as const;
export const PAIN_TYPES = ["sharp", "dull", "ache", "burning", "tightness", "tingling", "other"] as const;
export const PAIN_TRIGGERS = ["run", "gym", "yoga", "sitting", "walking", "other"] as const;

const painFields = {
  occurredAt: z.coerce.date().optional(),
  bodyArea: z.enum(PAIN_AREAS),
  side: z.enum(PAIN_SIDES).default("na"),
  intensity: z.number().int().min(0).max(10),
  type: z.enum(PAIN_TYPES),
  trigger: z.enum(PAIN_TRIGGERS).nullish(),
  trainingSessionId: uuid.nullish(),
  durationMin: z.number().int().min(0).max(1440).nullish(),
  affectsMovement: z.boolean().default(false),
  notes: z.string().trim().max(1000).nullish(),
};

export const logPainSchema = z.object({ id: uuid, ...painFields });
export type LogPainInput = z.input<typeof logPainSchema>;

export const updatePainSchema = z.object({ id: uuid, baseVersion, ...painFields });
export type UpdatePainInput = z.input<typeof updatePainSchema>;

export const painRefSchema = z.object({ id: uuid, baseVersion });
export type PainRefInput = z.input<typeof painRefSchema>;

export const listPainSchema = z.object({
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  includeResolved: z.boolean().default(true),
  limit: z.number().int().min(1).max(500).default(100),
});
export type ListPainInput = z.input<typeof listPainSchema>;
