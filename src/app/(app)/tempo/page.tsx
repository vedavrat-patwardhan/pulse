import type { Metadata } from "next";
import { Suspense } from "react";
import { TempoAvatar } from "@/components/pulse/tempo/tempo-avatar";
import { TempoPanel } from "@/components/pulse/tempo/tempo-panel";
import { getAppCtx } from "@/lib/get-ctx";

export const metadata: Metadata = { title: "Tempo", robots: { index: false, follow: false } };

async function Gate() {
  await getAppCtx(); // pages inside (app) enforce onboarding themselves
  return <TempoPanel className="h-[calc(100dvh-14rem)] min-h-[24rem] md:h-[calc(100dvh-9rem)]" />;
}

export default function TempoPage() {
  return (
    <div className="mx-auto max-w-2xl py-4 md:py-6">
      <header className="mb-4 flex items-center gap-3">
        <TempoAvatar size={40} />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Tempo</h1>
          <p className="text-[13px] text-muted-foreground">Your calm companion for routine, meals and rest.</p>
        </div>
      </header>
      <Suspense>
        <Gate />
      </Suspense>
    </div>
  );
}
