"use server";

import { runAction } from "@/lib/run-action";
import { completeOnboarding, type OnboardingInput } from "@/modules/onboarding";

export async function completeOnboardingAction(input: OnboardingInput) {
  return runAction(["/", "/today", "/plan", "/me"], (ctx) => completeOnboarding(ctx, input));
}
