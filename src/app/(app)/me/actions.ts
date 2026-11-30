"use server";

import { runAction } from "@/lib/run-action";
import { updateSettings } from "@/modules/profile/application/settings";
import { setTargets, type SetTargetsInput } from "@/modules/targets";

type UpdateSettingsInput = Parameters<typeof updateSettings>[1];

// Targets and timezone feed Today, Plan, Nutrition and the insights, so refresh them all.
const PATHS = ["/me", "/me/sleep", "/me/steps", "/today", "/plan", "/nutrition", "/insights"] as const;

export async function setTargetsAction(input: SetTargetsInput) {
  return runAction(PATHS, (ctx) => setTargets(ctx, input));
}

export async function updateSettingsAction(input: UpdateSettingsInput) {
  return runAction(PATHS, (ctx) => updateSettings(ctx, input));
}
