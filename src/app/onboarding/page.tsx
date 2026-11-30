import type { Metadata } from "next";
import { Suspense } from "react";
import { OnboardingEntry } from "@/components/pulse/onboarding/onboarding-entry";
import { stateToFormValues } from "@/components/pulse/onboarding/form-model";
import { getCtx } from "@/lib/get-ctx";
import { getOnboardingState } from "@/modules/onboarding";
import Loading from "./loading";

export const metadata: Metadata = { title: "Set up", robots: { index: false, follow: false } };

// User data is read inside <Suspense> so the layout shell streams immediately.
async function OnboardingContent() {
  const ctx = await getCtx();
  const state = await getOnboardingState(ctx);
  return <OnboardingEntry userId={ctx.userId} onboarded={state.onboarded} initial={stateToFormValues(state)} />;
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<Loading />}>
      <OnboardingContent />
    </Suspense>
  );
}
