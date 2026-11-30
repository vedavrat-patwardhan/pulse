import { z } from "zod";
import { ASSESSMENT_TESTS, TEST_DEFINITIONS, TIMES_OF_DAY, isPlausibleResult } from "./domain/tests";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1).optional();

export const conditionsSchema = z.object({
  timeOfDay: z.enum(TIMES_OF_DAY),
  fasted: z.boolean().optional(),
  surface: z.string().trim().max(60).optional(),
  footwear: z.string().trim().max(60).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type Conditions = z.infer<typeof conditionsSchema>;

export const resultSchema = z
  .object({
    test: z.enum(ASSESSMENT_TESTS),
    value: z.number().finite(),
    unit: z.string().trim().min(1).max(20),
    notes: z.string().trim().max(500).nullish(),
  })
  .superRefine((r, ctx) => {
    const def = TEST_DEFINITIONS[r.test];
    if (r.unit !== def.unit) ctx.addIssue({ code: "custom", path: ["unit"], message: `${def.label} is recorded in ${def.unitLabel}` });
    if (!isPlausibleResult(r.test, r.value)) ctx.addIssue({ code: "custom", path: ["value"], message: `${def.label}: that value looks out of range` });
  });

const results = z
  .array(resultSchema)
  .min(1, "Add at least one result")
  .max(ASSESSMENT_TESTS.length)
  .refine((rs) => new Set(rs.map((r) => r.test)).size === rs.length, "Each test can be recorded once");

/** Body readings taken at the same session; stored through the metrics module and linked from the assessment. */
export const bodySchema = z
  .object({
    weightKg: z.number().finite().positive().optional(),
    bodyFatPct: z.number().finite().positive().optional(),
    waist: z.object({ value: z.number().finite().positive(), unit: z.enum(["cm", "in"]) }).optional(),
  })
  .optional();

export const recordAssessmentSchema = z.object({
  id: uuid,
  scheduleId: uuid.nullish(),
  performedAt: z.coerce.date(),
  conditions: conditionsSchema,
  results,
  body: bodySchema,
});
export type RecordAssessmentInput = z.input<typeof recordAssessmentSchema>;

export const updateAssessmentSchema = z.object({
  id: uuid,
  baseVersion,
  performedAt: z.coerce.date().optional(),
  conditions: conditionsSchema.optional(),
  results: results.optional(),
});
export type UpdateAssessmentInput = z.input<typeof updateAssessmentSchema>;

export const deleteAssessmentSchema = z.object({ id: uuid, baseVersion });
export type DeleteAssessmentInput = z.input<typeof deleteAssessmentSchema>;
