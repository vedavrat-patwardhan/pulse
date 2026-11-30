import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/pulse/logo";
import { safeNextPath } from "@/lib/safe-redirect";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

type SearchParams = Promise<{ next?: string; deleted?: string }>;

// URL data is read inside <Suspense> so the static shell (wordmark) streams instantly.
async function LoginFormFromParams({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  return <LoginForm next={next} deleted={params.deleted === "1"} />;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    // Top-anchored (not centred) so switching to the taller sign-up form grows downward without moving the logo.
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col px-4 pb-12 pt-[max(3rem,12dvh)]">
      <header className="motion-rise mb-8 flex flex-col items-center text-center">
        <h1>
          <Logo size="lg" />
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">Your health. Your rhythm.</p>
      </header>
      <Suspense fallback={<div className="h-80" aria-hidden />}>
        <div className="motion-rise" style={{ "--i": 1 } as React.CSSProperties}>
          <LoginFormFromParams searchParams={searchParams} />
        </div>
      </Suspense>
    </main>
  );
}
