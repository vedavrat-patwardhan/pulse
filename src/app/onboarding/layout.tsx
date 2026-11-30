import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Logo } from "@/components/pulse/logo";

export const metadata: Metadata = { title: "Set up", robots: { index: false, follow: false } };

// Onboarding sits outside the (app) shell: just the wordmark and a single calm column.
export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="pb-6 pt-2">
        <Logo size="md" />
        <p className="mt-1 text-[13px] text-muted-foreground">Your health. Your rhythm.</p>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}
