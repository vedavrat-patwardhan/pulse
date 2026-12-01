"use server";

import { runAction } from "@/lib/run-action";
import { draftCoachProgramme, draftCustomFlow } from "@/modules/assistant/application/trainer";
import { saveCoachProfile, saveCoachProgramme, saveWorkoutFlow } from "@/modules/training/application/coach";
import { logCompletedWorkout } from "@/modules/training/application/sessions";
import type { WorkoutLogInput } from "@/modules/training/domain/flow";

const TRAIN = ["/train", "/train/programme", "/train/coach", "/today", "/train/history"] as const;

export async function draftCoachProgrammeAction(input: unknown) {
  return runAction([], (ctx) => draftCoachProgramme(ctx, input));
}

export async function draftCustomFlowAction(request: unknown) {
  return runAction([], (ctx) => draftCustomFlow(ctx, request));
}

export async function saveCoachProfileAction(input: unknown) {
  return runAction(["/train/coach"], (ctx) => saveCoachProfile(ctx, input));
}

export async function saveCoachProgrammeAction(input: unknown) {
  return runAction(TRAIN, (ctx) => saveCoachProgramme(ctx, input));
}

export async function saveWorkoutFlowAction(input: unknown) {
  return runAction(["/train/coach"], (ctx) => saveWorkoutFlow(ctx, input));
}

export async function logCompletedWorkoutAction(input: WorkoutLogInput) {
  return runAction(TRAIN, (ctx) => logCompletedWorkout(ctx, input));
}
