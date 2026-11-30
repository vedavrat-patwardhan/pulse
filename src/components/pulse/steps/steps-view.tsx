"use client";

import Link from "next/link";
import { Footprints, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import type { StepDay } from "@/modules/steps";
import { formatCount } from "../me/date-label";
import { StepsChart } from "./steps-chart";
import { averageLine, daysAtTargetLine, stepsPoints, targetPct } from "./steps-logic";
import { StepsSheet } from "./steps-sheet";

const BTN = "min-h-11";
const LABEL = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

type Stats = { daysLogged: number; avg: number | null; daysAtTarget: number | null };

export function StepsView({ today, days, target, stats }: { today: string; days: StepDay[]; target: number | null; stats: Stats }) {
  const [sheet, setSheet] = useState<{ open: boolean; date: string }>({ open: false, date: today });
  const todayDay = days.find((d) => d.date === today) ?? null;
  const steps = todayDay?.steps ?? null;
  const pct = targetPct(steps, target);
  const points = useMemo(() => stepsPoints(days, target), [days, target]);
  const knownDays = useMemo(() => Object.fromEntries(days.filter((d) => d.steps !== null).map((d) => [d.date, d])), [days]);
  const atTargetLine = daysAtTargetLine(stats.daysAtTarget, stats.daysLogged);
  const open = (date: string) => setSheet({ open: true, date });

  return (
    <div className="space-y-8">
      <section aria-label="Today" className="border-t border-border pt-4">
        <p className={LABEL}>Today</p>
        {steps === null ? (
          <EmptyState
            scene="chart"
            title="No steps logged today"
            description="Enter today's total from your phone or watch."
            action={
              <Button variant="primary" className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={() => open(today)}>
                Log steps
              </Button>
            }
          />
        ) : (
          <>
            <div className="mt-2 flex items-baseline gap-2">
              <p className="font-display text-5xl tabular-nums leading-none">{formatCount(steps)}</p>
              <p className="text-[14px] text-muted-foreground">steps</p>
            </div>
            {target != null && pct !== null ? (
              <div className="mt-3">
                <div
                  role="progressbar"
                  aria-label="Progress to today's step target"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1.5 text-[13px] text-muted-foreground tabular-nums">
                  {pct}% of {formatCount(target)}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-[13px] text-muted-foreground">
                No step target set. <Link href="/me" className="underline underline-offset-2">Set one in Me</Link>.
              </p>
            )}
            <div className="mt-4">
              <Button variant="secondary" className={BTN} icon={<Pencil aria-hidden className="size-4" />} onClick={() => open(today)}>
                Edit today
              </Button>
            </div>
          </>
        )}
      </section>

      <section aria-label="Last 30 days" className="border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={LABEL}>Last 30 days</h2>
          {steps !== null && (
            <Button variant="ghost" size="sm" className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={() => open(today)}>
              Log another day
            </Button>
          )}
        </div>
        <p className="mt-3 text-[14px] tabular-nums">{averageLine(stats.avg, stats.daysLogged)}</p>
        {atTargetLine && (
          <p className="text-[13px] text-muted-foreground tabular-nums">
            At or above {formatCount(target ?? 0)}: {atTargetLine}
          </p>
        )}
        <p className="text-[12.5px] text-muted-foreground">Gaps are days you didn&apos;t log; they&apos;re left out of the average.</p>
        <div className="mt-3">
          <StepsChart points={points} target={target} />
        </div>
      </section>

      <p className="flex items-start gap-2 border-t border-border pt-4 text-[13px] text-muted-foreground">
        <Footprints aria-hidden className="mt-0.5 size-4 shrink-0" />
        Automatic step sync isn&apos;t connected — enter steps from your phone or watch.
      </p>

      <StepsSheet
        open={sheet.open}
        onOpenChange={(o) => setSheet((s) => ({ ...s, open: o }))}
        date={sheet.date}
        today={today}
        target={target}
        knownDays={knownDays}
      />
    </div>
  );
}
