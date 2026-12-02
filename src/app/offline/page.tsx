import type { Metadata } from "next";
import { Logo } from "@/components/pulse/logo";
import { TryAgainButton } from "./try-again";

export const metadata: Metadata = { title: "Offline", robots: { index: false, follow: false } };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-6 text-center text-foreground">
      {/* The fallback must recover even when Next's client scripts could not load. */}
      <script dangerouslySetInnerHTML={{ __html: "window.addEventListener('online', () => window.location.reload(), { once: true });" }} />
      <Logo size="md" />
      <h1 className="text-2xl">You&apos;re offline</h1>
      <p className="max-w-xs text-muted-foreground">
        Logging offline arrives soon. Nothing you&apos;ve saved is lost.
      </p>
      <TryAgainButton />
    </main>
  );
}
