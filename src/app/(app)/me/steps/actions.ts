"use server";

import { runAction } from "@/lib/run-action";
import { deleteSteps, upsertSteps, type DeleteStepsInput, type UpsertStepsInput } from "@/modules/steps";

const PATHS = ["/me/steps", "/me", "/today", "/insights"] as const;

export async function upsertStepsAction(input: UpsertStepsInput) {
  return runAction(PATHS, (ctx) => upsertSteps(ctx, input));
}

export async function deleteStepsAction(input: DeleteStepsInput) {
  return runAction(PATHS, (ctx) => deleteSteps(ctx, input));
}
