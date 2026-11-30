"use client";

import "./globals.css";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-4 px-4">
          <h1 className="text-3xl">Something went wrong</h1>
          <p className="text-muted-foreground">PULSE hit an unexpected problem. Your data is safe. Please try again.</p>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Retry
          </button>
        </main>
      </body>
    </html>
  );
}
