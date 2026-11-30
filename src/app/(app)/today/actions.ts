"use server";

import { runAction } from "@/lib/run-action";
import {
  addActivity,
  applyShift,
  completeActivity,
  completeNow,
  correctActivityTimes,
  deleteActivity,
  pauseActivity,
  previewShift,
  reopenActivity,
  resolveOverdue,
  rescheduleActivity,
  resumeActivity,
  skipActivity,
  startActivity,
  undoShift,
  updateActivity,
  type AddActivityInput,
  type ApplyShiftInput,
  type CompleteNowInput,
  type CorrectActivityTimesInput,
  type DeleteActivityInput,
  type PreviewShiftInput,
  type RescheduleActivityInput,
  type ResolveOverdueInput,
  type SkipActivityInput,
  type TransitionRefInput,
  type UndoShiftInput,
  type UpdateActivityInput,
} from "@/modules/day";

const PATHS = ["/today", "/plan"] as const;

export async function startActivityAction(input: TransitionRefInput) {
  return runAction(PATHS, (ctx) => startActivity(ctx, input));
}
export async function pauseActivityAction(input: TransitionRefInput) {
  return runAction(PATHS, (ctx) => pauseActivity(ctx, input));
}
export async function resumeActivityAction(input: TransitionRefInput) {
  return runAction(PATHS, (ctx) => resumeActivity(ctx, input));
}
export async function completeActivityAction(input: TransitionRefInput) {
  return runAction(PATHS, (ctx) => completeActivity(ctx, input));
}
export async function completeNowAction(input: CompleteNowInput) {
  return runAction(PATHS, (ctx) => completeNow(ctx, input));
}
export async function skipActivityAction(input: SkipActivityInput) {
  return runAction(PATHS, (ctx) => skipActivity(ctx, input));
}
export async function reopenActivityAction(input: TransitionRefInput) {
  return runAction(PATHS, (ctx) => reopenActivity(ctx, input));
}
export async function rescheduleActivityTodayAction(input: RescheduleActivityInput) {
  return runAction(PATHS, (ctx) => rescheduleActivity(ctx, input));
}
export async function correctActivityTimesAction(input: CorrectActivityTimesInput) {
  return runAction(PATHS, (ctx) => correctActivityTimes(ctx, input));
}
export async function updateActivityAction(input: UpdateActivityInput) {
  return runAction(PATHS, (ctx) => updateActivity(ctx, input));
}
export async function addActivityTodayAction(input: AddActivityInput) {
  return runAction(PATHS, (ctx) => addActivity(ctx, input));
}
export async function deleteActivityTodayAction(input: DeleteActivityInput) {
  return runAction(PATHS, (ctx) => deleteActivity(ctx, input));
}

// Schedule shift ("Adjust day"): preview is read-only (no revalidation needed).
export async function previewShiftAction(input: PreviewShiftInput) {
  return runAction([], (ctx) => previewShift(ctx, input));
}
export async function applyShiftAction(input: ApplyShiftInput) {
  return runAction(PATHS, (ctx) => applyShift(ctx, input));
}
export async function undoShiftAction(input: UndoShiftInput) {
  return runAction(PATHS, (ctx) => undoShift(ctx, input));
}

// Catch-up: resolve several earlier activities (done / skipped) in one transaction.
export async function resolveOverdueAction(input: ResolveOverdueInput) {
  return runAction(PATHS, (ctx) => resolveOverdue(ctx, input));
}
