import { GymCard } from "@/components/pulse/training/gym-card";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/badge";
import { readFlow } from "@/modules/training/domain/flow";
import { StartProgrammeCard } from "@/components/pulse/training/start-programme-card";
import { TodaySessionCard, type TodayCardData } from "@/components/pulse/training/today-session-card";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { formatDuration, formatVolume, shortDate, weekdayName } from "@/components/pulse/training/format";
import { KIND_LABEL, sessionHref } from "@/components/pulse/training/routes";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { getActivePlan, getActiveSession, getProgrammeWeek, getScheduledSession, listHistory } from "@/modules/training";

export const metadata: Metadata = { title: "Train" };
export const unstable_dynamicStaleTime = 60;

async function TrainContent() {
  const ctx = await getAppCtx();
  const today = todayIn(ctx.tz);
  const planRequest = getActivePlan(ctx);
  const week = planRequest.then((plan) => plan?.currentWeek ? getProgrammeWeek(ctx, plan.currentWeek) : null);
  const history = listHistory(ctx, { limit: 5 });
  const [plan, scheduled, open] = await Promise.all([
    planRequest,
    getScheduledSession(ctx, today),
    getActiveSession(ctx),
  ]);

  const card: TodayCardData = {
    localDate: today,
    hasPlan: plan != null,
    openSession: open ? { id: open.id, kind: open.kind } : null,
    scheduled: scheduled
      ? {
          templateId: scheduled.template.id,
          name: scheduled.template.name,
          kind: scheduled.template.kind,
          targetDurationMin: scheduled.template.targetDurationMin,
          exerciseCount: readFlow(scheduled.template.prescription) ? 0 : (scheduled.template.exercises.length || (Array.isArray(scheduled.template.prescription?.steps) ? (scheduled.template.prescription.steps as unknown[]).length : 0)),
          weekNumber: scheduled.weekNumber,
          weeks: plan?.weeks ?? 16,
          isDeload: scheduled.isDeload,
          summary: scheduled.summary,
          session: scheduled.session,
        }
      : null,
  };

  return (
    <div className="mt-6 space-y-8">
      {plan?.state === "upcoming" && <p className="text-sm text-muted-foreground">{plan.name} starts {shortDate(plan.startDate)}</p>}
      <TodaySessionCard data={card} />
      <Suspense fallback={<a href="/gym/index.html#/home">Open Gym</a>}><GymCard /></Suspense>
      <section aria-labelledby="trainer-heading" className="rounded-xl border border-border bg-card p-5">
        <h2 id="trainer-heading" className="font-display text-[22px]">Tempo trainer</h2>
        <p className="mt-1 text-sm text-muted-foreground">Draft a week around your goals, build a timed session or log a workout you already did.</p>
        <div className="mt-3 flex flex-wrap gap-3 text-sm font-medium text-primary">
          <Link className="inline-flex min-h-11 items-center hover:underline" href="/train/coach#profile">Plan my training</Link>
          <Link className="inline-flex min-h-11 items-center hover:underline" href="/train/coach#build">Build a workout</Link>
          <Link className="inline-flex min-h-11 items-center hover:underline" href="/train/coach#log">Log activity</Link>
        </div>
      </section>

      {(!plan || plan.state === "finished") && <StartProgrammeCard defaultStart={today} />}

      <Suspense fallback={null}><WeekOverview request={week} today={today} /></Suspense>
      <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading recent sessions…</p>}>
        <RecentSessions request={history} />
      </Suspense>

      <nav aria-label="Training sections" className="flex flex-wrap gap-2">
        {[
          ["/train/programme", "Programme"],
          ["/train/history", "History"],
          ["/train/library", "Exercise library"],
        ].map(([href, label]) => (
          <Link key={href} href={href as string} className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-[14px] hover:bg-accent">{label}</Link>
        ))}
      </nav>
    </div>
  );
}

async function WeekOverview({ request, today }: { request: Promise<Awaited<ReturnType<typeof getProgrammeWeek>> | null>; today: string }) {
  const week = await request;
  if (!week) return null;
  return (
    <section aria-labelledby="week-heading">
                <div className="flex items-baseline justify-between">
                  <h2 id="week-heading" className="font-display text-[22px]">This week</h2>
                  <Link href={`/train/programme?week=${week.weekNumber}`} className="text-[14px] text-muted-foreground underline-offset-4 hover:underline">Programme</Link>
                </div>
                <ul className="mt-3 divide-y divide-border border-y border-border">
                  {week.days.map((d) => (
                    <li key={d.localDate} className="flex min-h-14 items-center gap-3 py-2">
                      <div className="w-16 shrink-0 text-[13px] text-muted-foreground tabular-nums">
                        <div className={d.localDate === today ? "font-medium text-foreground" : ""}>{weekdayName(d.dayOfWeek).slice(0, 3)}</div>
                        <div>{shortDate(d.localDate).split(" ").slice(1).join(" ")}</div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px]">{d.template?.name ?? "Nothing planned"}</p>
                        {d.summary && <p className="truncate text-[13px] text-muted-foreground">{d.summary}</p>}
                      </div>
                      {d.session?.status === "completed" ? (
                        <Link href={`/train/history/${d.session.id}`}><Badge tone="success" size="sm">Done</Badge></Link>
                      ) : d.session?.status === "in_progress" ? (
                        <Link href={sessionHref(d.template?.kind ?? "gym", d.session.id)}><Badge tone="primary" size="sm">In progress</Badge></Link>
                      ) : d.template && d.template.kind !== "rest" && d.localDate < today ? (
                        <span className="text-[13px] text-muted-foreground">Missed</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
  );
}

async function RecentSessions({ request }: { request: ReturnType<typeof listHistory> }) {
  const history = await request;
  return (
    <section aria-labelledby="recent-heading">
              <div className="flex items-baseline justify-between">
                <h2 id="recent-heading" className="font-display text-[22px]">Recent sessions</h2>
                <Link href="/train/history" className="text-[14px] text-muted-foreground underline-offset-4 hover:underline">History</Link>
              </div>
              {history.items.length === 0 ? (
                <p className="mt-3 text-[14px] text-muted-foreground">Finished sessions appear here, with your numbers and records.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border border-y border-border">
                  {history.items.map((s) => (
                    <li key={s.id}>
                      <Link href={`/train/history/${s.id}`} className="flex min-h-14 items-center gap-3 py-2 hover:bg-accent/40">
                        <span className="w-16 shrink-0 text-[13px] text-muted-foreground tabular-nums">{shortDate(s.localDate)}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px]">{s.templateName ?? KIND_LABEL[s.kind] ?? s.kind}</span>
                          <span className="block text-[13px] text-muted-foreground tabular-nums">
                            {formatDuration(s.durationSec)}
                            {s.volumeKg != null ? ` · ${formatVolume(s.volumeKg)}` : ""}
                            {s.distanceM != null ? ` · ${(s.distanceM / 1000).toFixed(2)} km` : ""}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
  );
}

export default function TrainPage() {
  return (
    <div className="py-4 md:py-6">
      <TrainHeader title="Train" tab="today" description="Sessions, programme and history" />
      <Suspense fallback={<TrainSkeleton />}><TrainContent /></Suspense>
    </div>
  );
}
