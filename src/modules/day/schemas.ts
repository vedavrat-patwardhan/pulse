import { z } from "zod";
import { atSchema } from "@/lib/at";
import { localDateSchema } from "@/lib/local-date";
import { ROUTINE_CATEGORIES } from "@/modules/routine/domain/categories";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1);
const minute = z.number().int().min(0).max(2879);
const reason = z.enum(["late_wake", "overran", "manual"]);

export const activityRefSchema = z.object({ id: uuid, baseVersion });
export type ActivityRefInput = z.input<typeof activityRefSchema>;

/** Activity transition input: `at` is the client-captured time of the tap (bounded, default now). */
export const transitionRefSchema = activityRefSchema.extend({ at: atSchema });
export type TransitionRefInput = z.input<typeof transitionRefSchema>;

export const skipActivitySchema = transitionRefSchema.extend({ reason: z.string().trim().max(200).optional() });
export type SkipActivityInput = z.input<typeof skipActivitySchema>;

export const completeNowSchema = transitionRefSchema.extend({
  durationMin: z.number().int().min(1).max(1440).optional(),
});
export type CompleteNowInput = z.input<typeof completeNowSchema>;

export const rescheduleActivitySchema = activityRefSchema.extend({
  startMinute: minute,
  endMinute: minute,
  reason: reason.default("manual"),
});
export type RescheduleActivityInput = z.input<typeof rescheduleActivitySchema>;

export const correctActivityTimesSchema = activityRefSchema
  .extend({
    actualStartAt: z.coerce.date().optional(),
    actualEndAt: z.coerce.date().optional(),
    durationMin: z.number().int().min(0).max(1440).optional(),
  })
  .refine((v) => v.actualStartAt || v.actualEndAt || v.durationMin !== undefined, {
    message: "Provide a start, an end or a duration to correct",
  });
export type CorrectActivityTimesInput = z.input<typeof correctActivityTimesSchema>;

export const previewShiftSchema = z.object({
  localDate: localDateSchema,
  anchorMinute: minute.optional(),
  deltaMin: z.number().int().min(-720).max(720),
});
export type PreviewShiftInput = z.input<typeof previewShiftSchema>;

export const applyShiftSchema = z.object({
  localDate: localDateSchema,
  reason: reason.default("manual"),
  moves: z
    .array(z.object({ id: uuid, baseVersion, toStart: minute, toEnd: minute }))
    .min(1)
    .max(100)
    .refine((m) => new Set(m.map((x) => x.id)).size === m.length, "Each activity can be moved once"),
});
export type ApplyShiftInput = z.input<typeof applyShiftSchema>;

export const resolveOverdueSchema = z.object({
  localDate: localDateSchema,
  at: atSchema,
  items: z
    .array(z.object({ id: uuid, baseVersion, action: z.enum(["done", "skip"]) }))
    .min(1)
    .max(100)
    .refine((items) => new Set(items.map((x) => x.id)).size === items.length, "Each activity can be resolved once"),
});
export type ResolveOverdueInput = z.input<typeof resolveOverdueSchema>;

export const undoShiftSchema = z.object({ batchId: uuid });
export type UndoShiftInput = z.input<typeof undoShiftSchema>;

export const addActivitySchema = z
  .object({
    localDate: localDateSchema,
    title: z.string().trim().min(1).max(120),
    category: z.enum(ROUTINE_CATEGORIES),
    startMinute: minute,
    endMinute: minute,
    isFixed: z.boolean().default(false),
    isOptional: z.boolean().default(false),
    description: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((v) => v.endMinute > v.startMinute, { message: "End must be after start", path: ["endMinute"] });
export type AddActivityInput = z.input<typeof addActivitySchema>;

export const updateActivitySchema = z.object({
  id: uuid,
  baseVersion,
  patch: z
    .object({
      title: z.string().trim().min(1).max(120),
      description: z.string().trim().max(1000).nullable(),
      notes: z.string().trim().max(2000).nullable(),
      category: z.enum(ROUTINE_CATEGORIES),
      isOptional: z.boolean(),
      isFixed: z.boolean(),
    })
    .partial()
    .strict(),
});
export type UpdateActivityInput = z.input<typeof updateActivitySchema>;

const timelineStart = z.number().int().min(0).max(1439).describe("Local minutes after midnight: 06:00 = 360, 06:30 = 390.");
const timelineDuration = z.number().int().min(1).max(1440);
const timelineRef = { id: uuid, baseVersion: baseVersion.optional() };
const timelineTime = { startMinute: timelineStart, durationMin: timelineDuration.optional() };
const timelineDetails = { title: z.string().trim().min(1).max(120), category: z.enum(ROUTINE_CATEGORIES) };

export const timelineCompletionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("complete"), ...timelineRef, ...timelineTime }),
  z.object({ action: z.literal("log"), ...timelineDetails, ...timelineTime, notes: z.string().trim().max(2000).optional() }),
]);
export const timelineEditSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip"), ...timelineRef }),
  z.object({ action: z.literal("move"), ...timelineRef, ...timelineTime }),
  z.object({ action: z.literal("add"), ...timelineDetails, ...timelineTime, durationMin: timelineDuration }),
  ...timelineCompletionSchema.options,
]);
export type TimelineCompletion = z.infer<typeof timelineCompletionSchema>;
export type TimelineEdit = z.infer<typeof timelineEditSchema>;

export const deleteActivitySchema = activityRefSchema;
export type DeleteActivityInput = z.input<typeof deleteActivitySchema>;

export const applyTemplateToDaySchema = z.object({ localDate: localDateSchema, templateId: uuid });
export type ApplyTemplateToDayInput = z.input<typeof applyTemplateToDaySchema>;
