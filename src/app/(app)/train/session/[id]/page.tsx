import type { Metadata } from "next";
import { Suspense } from "react";
import { GymSession } from "@/components/pulse/training/gym-session";
import { SessionSkeleton } from "@/components/pulse/training/train-skeletons";
import { loadActiveSession } from "../../_lib/load-session";

export const metadata: Metadata = { title: "Workout" };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await loadActiveSession(id, "gym");
  return <GymSession session={session} />;
}

export default function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SessionSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
