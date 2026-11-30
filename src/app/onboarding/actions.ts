"use server";

import { runAction } from "@/lib/run-action";
import { syncRulesFromPrefs } from "@/modules/notifications";
import { completeOnboarding, type OnboardingInput } from "@/modules/onboarding";

export async function completeOnboardingAction(input: OnboardingInput) {
  return runAction(["/", "/today", "/plan", "/me"], async (ctx) => {
    const result = await completeOnboarding(ctx, input);
    // Best effort: the notifications page also creates missing default rules on first visit.
    await syncRulesFromPrefs(ctx).catch(() => undefined);
    return result;
  });
}
