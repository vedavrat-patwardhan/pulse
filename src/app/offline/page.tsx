import type { Metadata } from "next";
import { TryAgainButton } from "./try-again";

export const metadata: Metadata = { title: "Offline · PULSE" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-6 text-center text-foreground">
      <p className="text-sm font-medium tracking-[0.3em]">PULSE</p>
      <h1 className="text-2xl">You&apos;re offline</h1>
      <p className="max-w-xs text-muted-foreground">
        Logging offline arrives soon. Nothing you&apos;ve saved is lost.
      </p>
      <TryAgainButton />
    </main>
  );
}
