import { z } from "zod";
import { atSchema } from "@/lib/at";
import { localDateSchema } from "@/lib/local-date";
import { flowResultSchema } from "./domain/flow";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1);
const text = (max: number) => z.string().trim().max(max);

export const EXERCISE_KINDS = ["strength", "cardio", "asana", "mobility", "stretch", "breathwork"] as const;
export const LOAD_TYPES = ["weight", "bodyweight", "assisted", "time", "distance"] as const;
export const SESSION_KINDS = ["gym", "run", "yoga", "mobility", "breathwork", "rest"] as const;
export const ACTIVITY_SESSION_CATEGORIES = ["gym", "run", "yoga", "mobility", "breathwork"] as const;
export const RUN_TYPES = ["easy", "run_walk", "tempo", "long", "recovery"] as const;

// ── Exercises ───────────────────────────────────────────────────────────────
export const listExercisesSchema = z.object({
  kind: z.enum(EXERCISE_KINDS).optional(),
  muscle: text(60).optional(),
  search: text(80).optional(),
  limit: z.number().int().min(1).max(500).default(300),
  offset: z.number().int().min(0).max(100_000).default(0),
});
export type ListExercisesInput = z.input<typeof listExercisesSchema>;

const exerciseFields = {
  name: text(100).min(1),
  kind: z.enum(EXERCISE_KINDS),
  primaryMuscles: z.array(text(40).min(1)).max(8).default([]),
  secondaryMuscles: z.array(text(40).min(1)).max(8).default([]),
  equipment: text(80).nullable().optional(),
  loadType: z.enum(LOAD_TYPES),
  isUnilateral: z.boolean().default(false),
  defaultRestSec: z.number().int().min(0).max(3600).nullable().optional(),
  instructions: text(1000).nullable().optional(),
  cautions: text(500).nullable().optional(),
};
export const createCustomExerciseSchema = z.object(exerciseFields);
export type CreateCustomExerciseInput = z.input<typeof createCustomExerciseSchema>;
export const updateCustomExerciseSchema = z.object({
  id: uuid,
  baseVersion,
  patch: z.object(exerciseFields).partial().strict(),
});
export type UpdateCustomExerciseInput = z.input<typeof updateCustomExerciseSchema>;
export const deleteCustomExerciseSchema = z.object({ id: uuid, baseVersion });
export type DeleteCustomExerciseInput = z.input<typeof deleteCustomExerciseSchema>;

// ── Programme ───────────────────────────────────────────────────────────────
export const createDefaultProgrammeSchema = z.object({ startDate: localDateSchema });
export type CreateDefaultProgrammeInput = z.input<typeof createDefaultProgrammeSchema>;

export const programmeWeekSchema = z.object({ weekNumber: z.number().int().min(1).max(104) });
export type ProgrammeWeekInput = z.input<typeof programmeWeekSchema>;

const templateRef = { templateId: uuid, baseVersion };
const slotFields = {
  targetSets: z.number().int().min(1).max(20),
  targetRepsMin: z.number().int().min(0).max(100).nullable(),
  targetRepsMax: z.number().int().min(0).max(100).nullable(),
  targetDurationSec: z.number().int().min(0).max(7200).nullable(),
  targetRpe: z.number().min(1).max(10).nullable(),
  restSec: z.number().int().min(0).max(3600),
  notes: text(300).nullable(),
};
const repsOrder = (v: { targetRepsMin?: number | null; targetRepsMax?: number | null }) =>
  v.targetRepsMin == null || v.targetRepsMax == null || v.targetRepsMax >= v.targetRepsMin;
const repsMsg = { message: "Max reps can't be below min reps", path: ["targetRepsMax"] };

export const updateTemplateExerciseSchema = z.object({
  ...templateRef,
  rowId: uuid,
  patch: z.object(slotFields).partial().strict().refine(repsOrder, repsMsg),
});
export type UpdateTemplateExerciseInput = z.input<typeof updateTemplateExerciseSchema>;

export const addTemplateExerciseSchema = z
  .object({
    ...templateRef,
    exerciseId: uuid,
    ...slotFields,
    targetSets: slotFields.targetSets.default(3),
    targetRepsMin: slotFields.targetRepsMin.default(8),
    targetRepsMax: slotFields.targetRepsMax.default(12),
    targetDurationSec: slotFields.targetDurationSec.default(null),
    targetRpe: slotFields.targetRpe.default(7),
    restSec: slotFields.restSec.default(90),
    notes: slotFields.notes.default(null),
  })
  .refine(repsOrder, repsMsg);
export type AddTemplateExerciseInput = z.input<typeof addTemplateExerciseSchema>;

export const removeTemplateExerciseSchema = z.object({ ...templateRef, rowId: uuid });
export type RemoveTemplateExerciseInput = z.input<typeof removeTemplateExerciseSchema>;

export const reorderTemplateExercisesSchema = z.object({
  ...templateRef,
  orderedIds: z.array(uuid).min(1).max(40),
});
export type ReorderTemplateExercisesInput = z.input<typeof reorderTemplateExercisesSchema>;

export const templateIdSchema = z.object({ id: uuid });
export const scheduledSessionSchema = z.object({ localDate: localDateSchema });

// ── Sessions ────────────────────────────────────────────────────────────────
export const startSessionSchema = z.object({
  id: uuid,
  localDate: localDateSchema,
  sessionTemplateId: uuid.nullable().optional(),
  kind: z.enum(SESSION_KINDS),
  plannedActivityId: uuid.nullable().optional(),
});
export type StartSessionInput = z.input<typeof startSessionSchema>;

export const startSessionForActivitySchema = z.object({ activityId: uuid, sessionId: uuid });
export type StartSessionForActivityInput = z.input<typeof startSessionForActivitySchema>;

export const sessionIdSchema = z.object({ id: uuid });

const setValues = {
  kind: z.enum(["warmup", "working", "drop", "failure"]),
  reps: z.number().int().min(0).max(1000).nullable(),
  weightKg: z.number().min(0).max(1000).nullable(),
  durationSec: z.number().int().min(0).max(86_400).nullable(),
  distanceM: z.number().min(0).max(1_000_000).nullable(),
  rpe: z.number().min(1).max(10).nullable(),
  notes: text(300).nullable(),
};
export const logSetSchema = z
  .object({
    id: uuid,
    sessionExerciseId: uuid,
    kind: setValues.kind.default("working"),
    reps: setValues.reps.default(null),
    weightKg: setValues.weightKg.default(null),
    durationSec: setValues.durationSec.default(null),
    distanceM: setValues.distanceM.default(null),
    rpe: setValues.rpe.default(null),
    notes: setValues.notes.default(null),
    at: atSchema,
  })
  .refine((v) => v.reps != null || v.durationSec != null || v.distanceM != null, {
    message: "Enter reps, a duration or a distance",
    path: ["reps"],
  });
export type LogSetInput = z.input<typeof logSetSchema>;

export const updateSetSchema = z.object({
  id: uuid,
  baseVersion,
  patch: z.object(setValues).partial().strict(),
});
export type UpdateSetInput = z.input<typeof updateSetSchema>;
export const deleteSetSchema = z.object({ id: uuid, baseVersion });
export type DeleteSetInput = z.input<typeof deleteSetSchema>;

export const addExerciseToSessionSchema = z.object({ id: uuid, sessionId: uuid, exerciseId: uuid });
export type AddExerciseToSessionInput = z.input<typeof addExerciseToSessionSchema>;
export const substituteExerciseSchema = z.object({ sessionExerciseId: uuid, baseVersion, newExerciseId: uuid });
export type SubstituteExerciseInput = z.input<typeof substituteExerciseSchema>;
export const reorderSessionExercisesSchema = z.object({ sessionId: uuid, orderedIds: z.array(uuid).min(1).max(40) });
export type ReorderSessionExercisesInput = z.input<typeof reorderSessionExercisesSchema>;
export const noteSessionExerciseSchema = z.object({ sessionExerciseId: uuid, notes: text(500).nullable() });
export type NoteSessionExerciseInput = z.input<typeof noteSessionExerciseSchema>;

export const sessionRefSchema = z.object({ id: uuid, baseVersion, at: atSchema });
export type SessionRefInput = z.input<typeof sessionRefSchema>;

const runSchema = z.object({
  environment: z.enum(["outdoor", "treadmill"]).nullable().optional(),
  runType: z.enum(RUN_TYPES).nullable().optional(),
  distanceM: z.number().min(0).max(1_000_000).nullable().optional(),
  durationSec: z.number().int().min(0).max(86_400).nullable().optional(),
  avgHr: z.number().int().min(20).max(250).nullable().optional(),
  maxHr: z.number().int().min(20).max(250).nullable().optional(),
  surface: text(60).nullable().optional(),
  discomfortNote: text(500).nullable().optional(),
});
const intervalSchema = z.object({
  type: z.enum(["warmup", "run", "walk", "cooldown"]),
  plannedSec: z.number().int().min(0).max(86_400),
  actualSec: z.number().int().min(0).max(86_400).nullable().optional(),
  distanceM: z.number().min(0).max(1_000_000).nullable().optional(),
  avgHr: z.number().int().min(20).max(250).nullable().optional(),
});
export const finishSessionSchema = sessionRefSchema.extend({
  rpe: z.number().int().min(1).max(10).nullable().optional(),
  notes: text(1000).nullable().optional(),
  discomfortNote: text(500).nullable().optional(),
  run: runSchema.optional(),
  intervals: z.array(intervalSchema).max(200).optional(),
  flowResults: z.array(flowResultSchema).max(60).optional(),
  flowActiveSec: z.number().int().min(0).max(86_400).optional(),
});
export type FinishSessionInput = z.input<typeof finishSessionSchema>;

export const listHistorySchema = z.object({
  kind: z.enum(SESSION_KINDS).optional(),
  cursor: z.string().max(80).nullable().optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
export type ListHistoryInput = z.input<typeof listHistorySchema>;
export const listPersonalRecordsSchema = z.object({ exerciseId: uuid.optional() });
export type ListPersonalRecordsInput = z.input<typeof listPersonalRecordsSchema>;
