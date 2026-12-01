import { FlowPlayer } from "@/components/pulse/training/flow-player";
import { readFlow } from "@/modules/training/domain/flow";
import type { Metadata } from "next";
import { Suspense } from "react";
import { RunSession } from "@/components/pulse/training/run-session";
import { SessionSkeleton } from "@/components/pulse/training/train-skeletons";
import { loadActiveSession } from "../../_lib/load-session";

export const metadata: Metadata = { title: "Run" };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await loadActiveSession(id, "run");
  const flow = readFlow(session.prescription);
  return flow ? <FlowPlayer session={session} flow={flow} /> : <RunSession session={session} />;
}

export default function RunPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SessionSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
