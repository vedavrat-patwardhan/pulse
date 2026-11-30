import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Set up" };

// Onboarding sits outside the (app) shell: just the wordmark and a single calm column.
export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="pb-6 pt-2">
        <p className="font-display text-[26px] font-semibold tracking-[0.28em] text-foreground">PULSE</p>
        <p className="mt-1 text-[13px] text-muted-foreground">Your health. Your rhythm.</p>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
