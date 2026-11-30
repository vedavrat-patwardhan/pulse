import { z } from "zod";
import { ROUTINE_CATEGORIES } from "./domain/categories";
import { recurrenceSchema } from "./domain/recurrence";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1);
const MAX_MINUTE = 2879;

export const routineItemFieldsSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    category: z.enum(ROUTINE_CATEGORIES),
    startMinute: z.number().int().min(0).max(MAX_MINUTE),
    durationMin: z.number().int().min(1).max(MAX_MINUTE),
    isFixed: z.boolean().default(false),
    isOptional: z.boolean().default(false),
    description: z.string().trim().max(1000).nullable().optional(),
    links: z.record(z.string(), z.json()).nullable().optional(),
  })
  .refine((v) => v.startMinute + v.durationMin <= MAX_MINUTE, {
    message: "Activity must end before the day after tomorrow starts",
    path: ["durationMin"],
  });

export const createTemplateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  recurrence: recurrenceSchema,
  priority: z.number().int().min(-100).max(100).default(0),
  active: z.boolean().default(true),
});
export type CreateTemplateInput = z.input<typeof createTemplateSchema>;

export const updateTemplateSchema = z.object({
  id: uuid,
  baseVersion,
  patch: z
    .object({
      name: z.string().trim().min(1).max(80),
      recurrence: recurrenceSchema,
      priority: z.number().int().min(-100).max(100),
      active: z.boolean(),
    })
    .partial()
    .strict(),
});
export type UpdateTemplateInput = z.input<typeof updateTemplateSchema>;

export const deleteTemplateSchema = z.object({ id: uuid, baseVersion });
export type DeleteTemplateInput = z.input<typeof deleteTemplateSchema>;

export const duplicateTemplateSchema = z.object({ id: uuid, name: z.string().trim().min(1).max(80).optional() });
export type DuplicateTemplateInput = z.input<typeof duplicateTemplateSchema>;

/** `id` + `baseVersion` present = update; both absent = create. */
export const upsertRoutineItemSchema = z.object({
  templateId: uuid,
  item: z
    .object({
      id: uuid.optional(),
      baseVersion: baseVersion.optional(),
      sortOrder: z.number().int().min(0).max(10_000).optional(),
    })
    .and(routineItemFieldsSchema)
    .refine((v) => !v.id || v.baseVersion !== undefined, {
      message: "baseVersion is required when updating an item",
      path: ["baseVersion"],
    }),
});
export type UpsertRoutineItemInput = z.input<typeof upsertRoutineItemSchema>;

export const deleteRoutineItemSchema = z.object({ id: uuid, baseVersion });
export type DeleteRoutineItemInput = z.input<typeof deleteRoutineItemSchema>;

export const reorderRoutineItemsSchema = z.object({
  templateId: uuid,
  orderedIds: z.array(uuid).min(1).max(200),
});
export type ReorderRoutineItemsInput = z.input<typeof reorderRoutineItemsSchema>;
