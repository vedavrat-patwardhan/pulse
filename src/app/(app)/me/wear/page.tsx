import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { PairWatch } from "@/components/pulse/wear/pair-watch";
import { getAppCtx } from "@/lib/get-ctx";
import { listWatches } from "@/modules/wear/device";

export const metadata: Metadata = { title: "Wear OS" };

async function Content() {
  const ctx = await getAppCtx();
  const format = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: ctx.tz });
  const watches = (await listWatches(ctx)).map(({ id, createdAt, expiresAt }) => ({
    id, created: format.format(createdAt), expires: expiresAt ? format.format(expiresAt) : "—",
  }));
  return (
    <div className="space-y-6 py-4 md:py-6">
      <PageHeader title="Wear OS" description="Play your Pulse workouts on your watch." />
      <PairWatch watches={watches} />
    </div>
  );
}

export default function WearPage() {
  return <Suspense fallback={<p className="py-4 text-sm text-muted-foreground">Loading watches…</p>}><Content /></Suspense>;
}
