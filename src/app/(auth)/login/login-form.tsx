"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { authenticate, type AuthFormState } from "./actions";

type Mode = "signin" | "signup" | "magic";

const MODES: { id: Mode; label: string; submit: string }[] = [
  { id: "signin", label: "Sign in", submit: "Sign in" },
  { id: "signup", label: "Create account", submit: "Create account" },
  { id: "magic", label: "Email link", submit: "Email me a link" },
];

const inputClass =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

export function LoginForm({ next, initialError }: { next: string; initialError?: string }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [state, action, pending] = useActionState<AuthFormState, FormData>(authenticate, {
    error: initialError,
  });
  const current = MODES.find((m) => m.id === mode) ?? MODES[0]!;

  return (
    <div className="w-full">
      <div role="tablist" aria-label="Authentication method" className="mb-6 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            onClick={() => setMode(m.id)}
            className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
              mode === m.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <form action={action} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="mode" value={mode} />
        <input type="hidden" name="next" value={next} />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="email" className="text-sm font-medium text-foreground">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            className={inputClass}
            aria-invalid={state.fieldErrors?.email ? true : undefined}
            aria-describedby={state.fieldErrors?.email ? "email-error" : undefined}
          />
          {state.fieldErrors?.email && (
            <p id="email-error" className="text-xs text-destructive">
              {state.fieldErrors.email}
            </p>
          )}
        </div>

        {mode !== "magic" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="password" className="text-sm font-medium text-foreground">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              required
              className={inputClass}
              aria-invalid={state.fieldErrors?.password ? true : undefined}
              aria-describedby={state.fieldErrors?.password ? "password-error" : undefined}
            />
            {state.fieldErrors?.password && (
              <p id="password-error" className="text-xs text-destructive">
                {state.fieldErrors.password}
              </p>
            )}
          </div>
        )}

        <div aria-live="polite" className="min-h-5 text-sm">
          {state.error && <p className="text-destructive">{state.error}</p>}
          {state.message && <p className="text-muted-foreground">{state.message}</p>}
        </div>

        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending ? "One moment…" : current.submit}
        </Button>
      </form>
    </div>
  );
}
