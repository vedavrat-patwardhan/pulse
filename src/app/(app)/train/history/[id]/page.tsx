import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/badge";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { formatDuration, formatKg, formatKm, formatPr, formatVolume, PR_LABEL, shortDate } from "@/components/pulse/training/format";
import { KIND_LABEL, sessionHref } from "@/components/pulse/training/routes";
import { NotFoundError } from "@/lib/errors";
import { getAppCtx } from "@/lib/get-ctx";
import { flowResultSchema, readFlow } from "@/modules/training/domain/flow";
import { formatPace } from "@/modules/training/domain/run";
import { getSession, getSessionSummary } from "@/modules/training";

export const metadata: Metadata = { title: "Session" };

type Params = Promise<{ id: string }>;
type SearchParams = Promise<{ done?: string | string[] }>;

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-card px-4 py-3">
      <dt className="text-[12px] text-muted-foreground">{label}</dt>
      <dd className="font-display text-[24px] leading-tight tabular-nums">{value}</dd>
    </div>
  );
}

async function Content({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await getAppCtx();
  let data;
  try {
    data = await Promise.all([getSession(ctx, id), getSessionSummary(ctx, id)]);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const [session, summary] = data;
  const justFinished = (Array.isArray(sp.done) ? sp.done[0] : sp.done) === "1" && session.status === "completed";
  const title = session.templateName ?? KIND_LABEL[session.kind] ?? "Session";
  const pace = summary.run?.pace;
  const flow = readFlow(session.prescription);
  const otherSteps = (flowResultSchema.array().safeParse(session.prescription?.flowResults).data ?? [])
    .flatMap((result) => {
      const step = flow?.steps[result.stepIndex];
      return step && !step.exerciseId ? [{ ...result, name: step.name }] : [];
    });

  return (
    <div className="py-4 md:py-6">
      <TrainHeader title={title} description={`${shortDate(session.localDate)}${session.weekNumber ? ` · week ${session.weekNumber}` : ""}`} breadcrumbs={[{ label: "History", href: "/train/history" }]} />
      <div className="mt-6 space-y-8">
        {justFinished && (
          <div role="status" className="rounded-[10px] border border-border bg-card p-4">
            <p className="font-display text-[22px]">Session saved</p>
            <p className="text-[14px] text-muted-foreground">
              {summary.prs.length > 0 ? `${summary.prs.length} new personal ${summary.prs.length === 1 ? "record" : "records"}. ` : ""}
              {session.activity ? (summary.activitySynced ? "Today’s plan is updated." : "Check the linked activity on Today.") : "Your workout is in training history."}
            </p>
          </div>
        )}
        {session.status === "in_progress" && (
          <Link href={sessionHref(session.kind, session.id)} className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground">Resume session</Link>
        )}
        {session.status === "abandoned" && <Badge tone="warning">Discarded</Badge>}

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-border bg-border sm:grid-cols-4">
          <Stat label="Duration" value={formatDuration(summary.durationSec)} />
          {session.kind === "gym" && <Stat label="Volume" value={formatVolume(summary.volumeKg)} />}
          {session.kind === "gym" && <Stat label="Sets" value={String(summary.setCount)} />}
          {summary.run && <Stat label="Distance" value={formatKm(summary.run.distanceM)} />}
          {summary.run && <Stat label="Pace" value={pace ? `${formatPace(pace.secPerKm)} /km` : "—"} />}
          {summary.run?.avgHr != null && <Stat label="Avg heart rate" value={`${summary.run.avgHr} bpm`} />}
          <Stat label="Effort (RPE)" value={summary.rpe != null ? `${summary.rpe} / 10` : "—"} />
        </dl>

        {summary.prs.length > 0 && (
          <section aria-labelledby="prs">
            <h2 id="prs" className="font-display text-[22px]">Personal records</h2>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {summary.prs.map((p) => (
                <li key={`${p.exerciseId}-${p.type}-${p.qualifier}`} className="flex min-h-12 items-center justify-between gap-3 py-2">
                  <span className="text-[15px]">{p.exerciseName}</span>
                  <span className="text-[14px] text-muted-foreground tabular-nums">{PR_LABEL[p.type] ?? p.type}: {formatPr(p)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {session.run && (
          <p className="text-[14px] text-muted-foreground">
            {[session.run.environment, session.run.surface, session.run.runType?.replace("_", "-")].filter(Boolean).join(" · ")}
            {session.run.distanceM == null ? " · distance wasn't recorded" : ""}
          </p>
        )}

        {otherSteps.length > 0 && (
          <section aria-labelledby="completed-flow-steps">
            <h2 id="completed-flow-steps" className="font-display text-[22px]">Completed activities</h2>
            <ol className="mt-3 divide-y divide-border border-y border-border">
              {otherSteps.map((step) => <li key={`${step.stepIndex}:${step.setIndex}`} className="flex justify-between gap-3 py-2 text-sm">
                <span>{step.name}</span>
                <span className="text-muted-foreground">{step.reps != null ? `${step.reps} reps` : formatDuration(step.durationSec)}</span>
              </li>)}
            </ol>
          </section>
        )}

        {session.exercises.some((e) => e.sets.length > 0) && (
          <section aria-labelledby="ex">
            <h2 id="ex" className="font-display text-[22px]">Exercises</h2>
            <ul className="mt-3 divide-y divide-border border-y border-border">
              {session.exercises.filter((e) => e.sets.length > 0).map((e) => (
                <li key={e.id} className="py-3">
                  <p className="text-[15px]">{e.name}</p>
                  <p className="text-[13px] text-muted-foreground tabular-nums">
                    {e.sets.map((s) => `${s.weightKg != null ? `${formatKg(s.weightKg)} × ` : ""}${s.reps != null ? s.reps : s.durationSec != null ? `${s.durationSec}s` : "—"}`).join("  ·  ")}
                  </p>
                  {e.notes && <p className="mt-1 text-[13px]">{e.notes}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {session.steps.length > 0 && (
          <section aria-labelledby="steps">
            <h2 id="steps" className="font-display text-[22px]">Routine</h2>
            <ol className="mt-3 divide-y divide-border border-y border-border">
              {session.steps.map((s, i) => (
                <li key={i} className="flex min-h-11 items-center justify-between gap-3 py-2 text-[14px]">
                  <span>{s.name}</span>
                  <span className="text-muted-foreground tabular-nums">{formatDuration(s.durationSec)}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {(session.notes || session.discomfortNote) && (
          <section aria-labelledby="notes" className="space-y-2">
            <h2 id="notes" className="font-display text-[22px]">Notes</h2>
            {session.notes && <p className="text-[14px]">{session.notes}</p>}
            {session.discomfortNote && <p className="text-[14px] text-muted-foreground">Discomfort: {session.discomfortNote}</p>}
          </section>
        )}

        <Link href="/train" className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-[14px] hover:bg-accent">Back to Train</Link>
      </div>
    </div>
  );
}

export default function SessionDetailPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<TrainSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
