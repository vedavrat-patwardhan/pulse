import { z } from "zod";
import { isAllowedPushEndpoint } from "./domain/push-endpoint";
import { reminderKindSchema, scheduleSchema } from "./domain/types";

export const createRuleSchema = z.object({
  kind: reminderKindSchema,
  schedule: scheduleSchema,
  enabled: z.boolean().default(true),
  respectQuietHours: z.boolean().default(true),
});
export type CreateRuleInput = z.input<typeof createRuleSchema>;

export const updateRuleSchema = z.object({
  id: z.uuid(),
  baseVersion: z.number().int().min(1),
  enabled: z.boolean().optional(),
  schedule: scheduleSchema.optional(),
  respectQuietHours: z.boolean().optional(),
});
export type UpdateRuleInput = z.input<typeof updateRuleSchema>;

export const deleteRuleSchema = z.object({ id: z.uuid() });
export type DeleteRuleInput = z.input<typeof deleteRuleSchema>;

export const snoozeAllSchema = z.object({ minutes: z.number().int().min(1).max(7 * 24 * 60) });
export type SnoozeAllInput = z.input<typeof snoozeAllSchema>;

export const pauseUntilSchema = z.object({ until: z.coerce.date() });
export type PauseUntilInput = z.input<typeof pauseUntilSchema>;

export const quietHoursSchema = z.object({
  enabled: z.boolean(),
  startMinute: z.number().int().min(0).max(1439),
  endMinute: z.number().int().min(0).max(1439),
});
export type QuietHoursInput = z.input<typeof quietHoursSchema>;

export const savePushSubscriptionSchema = z.object({
  endpoint: z.url().max(2048).refine(isAllowedPushEndpoint, "Unsupported push service."),
  keys: z.object({ p256dh: z.string().min(1).max(512), auth: z.string().min(1).max(256) }),
  userAgent: z.string().max(512).nullish(),
});
export type SavePushSubscriptionInput = z.input<typeof savePushSubscriptionSchema>;

export const deletePushSubscriptionSchema = z.object({ endpoint: z.string().min(1).max(2048) });
export type DeletePushSubscriptionInput = z.input<typeof deletePushSubscriptionSchema>;
