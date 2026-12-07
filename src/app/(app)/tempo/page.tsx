import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TempoAvatar } from "@/components/pulse/tempo/tempo-avatar";
import { TempoPanel } from "@/components/pulse/tempo/tempo-panel";
import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Tempo", robots: { index: false, follow: false } };

type Params = Promise<{ date?: string | string[]; timeline?: string | string[] }>;

async function Gate({ searchParams }: { searchParams: Params }) {
  const [{ tz }, { date, timeline }] = await Promise.all([getAppCtx(), searchParams]);
  const day = typeof date === "string" && isLocalDate(date) ? date : timeline === "today" ? todayIn(tz) : undefined;
  return <TempoPanel key={day} initialDraft={day ? `Update my timeline for ${day}: ` : undefined}
    className="h-[calc(var(--tempo-vvh,100dvh)-7.5rem)] min-h-[16rem] md:h-[calc(100dvh-9rem)]" />;
}

export default function TempoPage({ searchParams }: { searchParams: Params }) {
  return (
    <div className="mx-auto max-w-2xl py-2 md:py-6">
      <header className="mb-2 flex items-center gap-2 md:mb-4 md:gap-3">
        <Link href="/today" aria-label="Back to Today" className="-ml-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:hidden">
          <ChevronLeft className="size-5" />
        </Link>
        <TempoAvatar size={40} />
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Tempo</h1>
          <p className="text-[13px] text-muted-foreground max-md:hidden">Your calm companion for routine, meals and rest.</p>
        </div>
      </header>
      <Suspense>
        <Gate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
