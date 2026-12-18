import { WatchHistory } from "@/components/pulse/wear/watch-history";
import { watchHistory } from "@/modules/wear/sessions";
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
  const [paired, history] = await Promise.all([listWatches(ctx), watchHistory(ctx)]);
  const watches = paired.map(({ id, createdAt, expiresAt }) => ({
    id, created: format.format(createdAt), expires: expiresAt ? format.format(expiresAt) : "—",
  }));
  return (
    <div className="space-y-6 py-4 md:py-6">
      <PageHeader title="Wear OS" description="Follow your plan on the watch and review each workout here." />
      <WatchHistory history={history} tz={ctx.tz} />
      <PairWatch watches={watches} />
    </div>
  );
}

export default function WearPage() {
  return <Suspense fallback={<p className="py-4 text-sm text-muted-foreground">Loading watches…</p>}><Content /></Suspense>;
}
