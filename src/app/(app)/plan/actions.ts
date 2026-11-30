"use server";

import { runAction } from "@/lib/run-action";
import {
  addActivity,
  applyTemplateToDay,
  deleteActivity,
  getOrCreateDailyPlan,
  rescheduleActivity,
  updateActivity,
  type AddActivityInput,
  type ApplyTemplateToDayInput,
  type DeleteActivityInput,
  type RescheduleActivityInput,
  type UpdateActivityInput,
} from "@/modules/day";
import {
  createDefaultTemplates,
  createTemplate,
  deleteRoutineItem,
  deleteTemplate,
  duplicateTemplate,
  reorderRoutineItems,
  updateTemplate,
  upsertRoutineItem,
  type CreateTemplateInput,
  type DeleteRoutineItemInput,
  type DeleteTemplateInput,
  type DuplicateTemplateInput,
  type ReorderRoutineItemsInput,
  type UpdateTemplateInput,
  type UpsertRoutineItemInput,
} from "@/modules/routine";

const PATHS = ["/plan", "/today"] as const;

export async function createTemplateAction(input: CreateTemplateInput) {
  return runAction(PATHS, (ctx) => createTemplate(ctx, input));
}
export async function updateTemplateAction(input: UpdateTemplateInput) {
  return runAction(PATHS, (ctx) => updateTemplate(ctx, input));
}
export async function deleteTemplateAction(input: DeleteTemplateInput) {
  return runAction(PATHS, (ctx) => deleteTemplate(ctx, input));
}
export async function duplicateTemplateAction(input: DuplicateTemplateInput) {
  return runAction(PATHS, (ctx) => duplicateTemplate(ctx, input));
}
export async function upsertRoutineItemAction(input: UpsertRoutineItemInput) {
  return runAction(PATHS, (ctx) => upsertRoutineItem(ctx, input));
}
export async function deleteRoutineItemAction(input: DeleteRoutineItemInput) {
  return runAction(PATHS, (ctx) => deleteRoutineItem(ctx, input));
}
export async function reorderRoutineItemsAction(input: ReorderRoutineItemsInput) {
  return runAction(PATHS, (ctx) => reorderRoutineItems(ctx, input));
}
export async function createDefaultTemplatesAction() {
  return runAction(PATHS, (ctx) => createDefaultTemplates(ctx));
}

export async function applyTemplateToDayAction(input: ApplyTemplateToDayInput) {
  return runAction(PATHS, (ctx) => applyTemplateToDay(ctx, input));
}
/** Calendar drag: moves an upcoming/paused activity's planned window. */
export async function rescheduleActivityAction(input: RescheduleActivityInput) {
  return runAction(PATHS, (ctx) => rescheduleActivity(ctx, input));
}
export async function addActivityAction(input: AddActivityInput) {
  return runAction(PATHS, (ctx) => addActivity(ctx, input));
}
export async function deleteActivityAction(input: DeleteActivityInput) {
  return runAction(PATHS, (ctx) => deleteActivity(ctx, input));
}
/** Materialises a day's plan from its resolved template (idempotent). Used by "Create this day's plan". */
export async function createDayPlanAction(localDate: string) {
  return runAction(PATHS, async (ctx) => {
    const { plan, created, template } = await getOrCreateDailyPlan(ctx, localDate);
    return { planId: plan.id, created, templateName: template?.name ?? null };
  });
}
/** Edits an activity's title, category or flags (used for the category sheet after a calendar create). */
export async function updateActivityAction(input: UpdateActivityInput) {
  return runAction(PATHS, (ctx) => updateActivity(ctx, input));
}
