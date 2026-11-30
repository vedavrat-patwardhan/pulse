"use client";

import { Button } from "@/components/button";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-4">
      <h1 className="font-display text-3xl">Something went wrong</h1>
      <p className="text-muted-foreground">We could not load this page. Your data is safe. Please try again.</p>
      <Button onClick={() => reset()}>Retry</Button>
    </main>
  );
}
