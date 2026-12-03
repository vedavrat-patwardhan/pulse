import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/badge";
import { StartProgrammeCard } from "@/components/pulse/training/start-programme-card";
import { TrainHeader } from "@/components/pulse/training/train-header";
import { TrainSkeleton } from "@/components/pulse/training/train-skeletons";
import { formatDuration, shortDate, weekdayName } from "@/components/pulse/training/format";
import { KIND_LABEL } from "@/components/pulse/training/routes";
import { ProgrammePause } from "@/components/pulse/training/programme-pause";
import { listPausedProgrammes } from "@/modules/training/application/programme";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { getActivePlan, getProgrammeWeek } from "@/modules/training";

export const metadata: Metadata = { title: "Programme" };

type SearchParams = Promise<{ week?: string | string[] }>;

async function ProgrammeContent({ searchParams }: { searchParams: SearchParams }) {
  const [params, ctx] = await Promise.all([searchParams, getAppCtx()]);
  const plan = await getActivePlan(ctx);
  if (!plan) {
    const [today, paused] = await Promise.all([todayIn(ctx.tz), listPausedProgrammes(ctx)]);
    return (
      <div className="py-4 md:py-6">
        <TrainHeader title="Programme" tab="programme" description="Your training plan" />
        <div className="mt-6">
          <Link href="/train/coach#profile" className="mb-4 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">Create a personalised programme</Link>
          {paused.length > 0 && (
            <section aria-label="Paused programmes" className="mb-6 space-y-3">
              <h2 className="font-display text-xl">Paused programmes</h2>
              {paused.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4">
                  <p>{item.name}</p><ProgrammePause id={item.id} paused />
                </div>
              ))}
            </section>
          )}
          <StartProgrammeCard defaultStart={today} />
        </div>
      </div>
    );
  }

  const raw = Number(Array.isArray(params.week) ? params.week[0] : params.week);
  const weekNumber = Number.isInteger(raw) && raw >= 1 && raw <= plan.weeks ? raw : (plan.currentWeek ?? 1);
  const week = await getProgrammeWeek(ctx, weekNumber);
  const today = todayIn(ctx.tz);

  return (
    <div className="py-4 md:py-6">
      <TrainHeader title="Programme" tab="programme" description={`${plan.name} · starts ${shortDate(plan.startDate)}`} />
      <div className="mt-6 space-y-8">
        <div className="flex flex-wrap items-center gap-3">
        <Link href="/train/coach#profile" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">{plan.state === "finished" ? "Plan a new training week" : "Adjust with Tempo"}</Link>
        {plan.state !== "finished" && <ProgrammePause id={plan.id} />}
        </div>
        {plan.phases.length > 0 && <section aria-labelledby="phases">
          <h2 id="phases" className="sr-only">Phases</h2>
          <ol className="grid gap-px overflow-hidden rounded-[10px] border border-border bg-border sm:grid-cols-4">
            {plan.phases.map((p) => {
              const active = plan.currentWeek != null && plan.currentWeek >= p.weekFrom && plan.currentWeek <= p.weekTo;
              return (
                <li key={p.id} className="bg-card px-4 py-3" aria-current={active ? "step" : undefined}>
                  <p className="flex items-center gap-2 text-[15px] font-medium">{p.name}{active && <Badge size="sm" tone="primary">Now</Badge>}</p>
                  <p className="text-[12px] text-muted-foreground tabular-nums">Weeks {p.weekFrom}–{p.weekTo}</p>
                  {p.focus && <p className="mt-1 text-[13px] text-muted-foreground">{p.focus}</p>}
                </li>
              );
            })}
          </ol>
        </section>}

        <nav aria-label="Week" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex gap-1.5">
            {plan.weekRows.map((w) => {
              const active = w.weekNumber === weekNumber;
              return (
                <li key={w.weekNumber}>
                  <Link
                    href={`/train/programme?week=${w.weekNumber}`}
                    aria-current={active ? "page" : undefined}
                    aria-label={`Week ${w.weekNumber}${w.isDeload ? ", lighter week" : ""}${plan.currentWeek === w.weekNumber ? ", current" : ""}`}
                    className={`relative inline-flex size-10 items-center justify-center rounded-full text-[14px] tabular-nums ${active ? "bg-primary text-primary-foreground" : "border border-border hover:bg-accent"}`}
                  >
                    {w.weekNumber}
                    {w.isDeload && <span aria-hidden className="absolute right-1 top-1 size-1.5 rounded-full bg-warning" />}
                    {plan.currentWeek === w.weekNumber && !active && <span aria-hidden className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <section aria-labelledby="week-h">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="week-h" className="font-display text-[22px]">Week {week.weekNumber}</h2>
            {week.phase && <Badge size="sm">{week.phase.name}</Badge>}
            {week.isDeload && <Badge size="sm" tone="warning">Lighter week</Badge>}
          </div>
          {week.notes && <p className="mt-1 text-[14px] text-muted-foreground">{week.notes}</p>}
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {week.days.map((d) => (
              <li key={d.localDate} className="flex min-h-14 items-center gap-3 py-2">
                <div className="w-20 shrink-0 text-[13px] text-muted-foreground tabular-nums">
                  <div className={d.localDate === today ? "font-medium text-foreground" : ""}>{weekdayName(d.dayOfWeek).slice(0, 3)}</div>
                  <div>{shortDate(d.localDate).split(" ").slice(1).join(" ")}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px]">{d.template?.name ?? "Nothing planned"}</p>
                  <p className="truncate text-[13px] text-muted-foreground">
                    {d.template ? [KIND_LABEL[d.template.kind], d.summary, d.template.targetDurationMin ? formatDuration(d.template.targetDurationMin * 60) : null, d.template.exerciseCount && !d.template.isFlow ? `${d.template.exerciseCount} exercises` : null].filter(Boolean).join(" · ") : ""}
                  </p>
                </div>
                {d.template && d.template.kind !== "rest" && (
                  <Link href={`/train/programme/templates/${d.template.id}`} className="inline-flex min-h-11 items-center px-2 text-[14px] text-muted-foreground underline-offset-4 hover:underline">
                    {d.template.kind === "gym" && !d.template.isFlow ? "Edit" : "View"}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export default function ProgrammePage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<TrainSkeleton />}>
      <ProgrammeContent searchParams={searchParams} />
    </Suspense>
  );
}
