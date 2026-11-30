"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/skeleton";
import type { SeriesBlock } from "@/modules/analytics";

const Card = dynamic(() => import("./metric-card").then((m) => m.MetricCard), {
  ssr: false,
  loading: () => <Skeleton shape="block" height={320} />,
});

/** The deep-dive chart, loaded on demand. */
export function DetailChart({ block, note }: { block: SeriesBlock; note?: string }) {
  return <Card block={block} showRolling={block.kind === "line"} note={note} />;
}
