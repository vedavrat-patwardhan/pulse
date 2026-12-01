import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActivityLog } from "@/components/pulse/training/activity-log";
import { CoachProfilePanel } from "@/components/pulse/training/coach-profile";
import { CoachPanel, FlowSteps, WorkoutStartButton } from "@/components/pulse/training/coach-ui";
import { FlowBuilder } from "@/components/pulse/training/flow-builder";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { getAppCtx } from "@/lib/get-ctx";
import { isLocalDate } from "@/lib/local-date";
import { formatMinute, instantToLocalMinute, todayIn } from "@/lib/time";
import { getCoachProfile, listWorkoutFlows } from "@/modules/training/application/coach";
import { getActivePlan } from "@/modules/training/application/programme";

export const metadata: Metadata = { title: "Tempo trainer" };

type Params = Promise<{ date?: string }>;

async function Content({ searchParams }: { searchParams: Params }) {
  const [ctx, { date }] = await Promise.all([getAppCtx(), searchParams]);
  const [profile, workouts, plan] = await Promise.all([getCoachProfile(ctx), listWorkoutFlows(ctx), getActivePlan(ctx)]);
  const now = new Date();
  const today = todayIn(ctx.tz, now);

  return (
    <div className="space-y-6 py-4 md:py-6">
      <TrainHeader title="Tempo trainer" tab="coach" description="Plan your training, play a session and record what you did." />
      <nav aria-label="Trainer sections" className="flex flex-wrap gap-2">
        {[
          ["profile", "Training profile"], ["build", "Build workout"], ["log", "Log activity"],
        ].map(([id, label]) => <Link key={id} href={`#${id}`} className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm hover:bg-accent">{label}</Link>)}
      </nav>
      <CoachProfilePanel initial={profile} today={today} activePlanId={plan?.id ?? null} />
      <FlowBuilder today={today} />
      {workouts.length > 0 && (
        <CoachPanel id="saved" title="Saved workouts">
          <ul className="divide-y divide-border">
            {workouts.map(({ id, flow }) => (
              <li key={id} className="grid gap-3 py-3 sm:grid-cols-[1fr_auto]">
                <details><summary className="cursor-pointer py-2 font-medium">{flow.name}</summary><FlowSteps flow={flow} /></details>
                <WorkoutStartButton id={id} kind={flow.kind} date={today} />
              </li>
            ))}
          </ul>
        </CoachPanel>
      )}
      <ActivityLog today={today} date={isLocalDate(date) && date <= today ? date : today} clock={formatMinute(instantToLocalMinute(now, today, ctx.tz))} tz={ctx.tz} />
    </div>
  );
}

export default function CoachPage({ searchParams }: { searchParams: Params }) {
  return <Suspense fallback={<TrainSkeleton />}><Content searchParams={searchParams} /></Suspense>;
}
