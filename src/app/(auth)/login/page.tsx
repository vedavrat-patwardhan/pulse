import type { Metadata } from "next";
import { Suspense } from "react";
import { safeNextPath } from "@/lib/safe-redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  callback: "That sign-in link didn't work. Please request a new one.",
  confirm: "That confirmation link is invalid or has expired.",
};

type SearchParams = Promise<{ next?: string; error?: string }>;

// URL data is read inside <Suspense> so the static shell (wordmark) streams instantly.
async function LoginFormFromParams({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const initialError = params.error ? ERRORS[params.error] : undefined;
  return <LoginForm next={next} initialError={initialError} />;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-4 py-12">
      <header className="mb-8 text-center">
        <h1 className="text-2xl font-semibold tracking-[0.3em] text-foreground">PULSE</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your health. Your rhythm.</p>
      </header>
      <Suspense fallback={<div className="h-80" aria-hidden />}>
        <LoginFormFromParams searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
