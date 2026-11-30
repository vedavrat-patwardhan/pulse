"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { ActivityRings } from "@/components/activity-rings";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { addDays } from "@/lib/local-date";
import type { DaySummary } from "@/modules/day/domain/summary";
import { MacroMini } from "../nutrition/macro-mini";
import { longDateLabel, type ActivityView } from "./activity-model";
import {
  buildRingDays,
  buildRingGoals,
  buildRingValues,
  recoveryLine,
  sleepLine,
  stepsLine,
  type TodayExtras,
} from "./today-model";

const LETTER = ["S", "M", "T", "W", "T", "F", "S"];

const Unavailable = ({ what }: { what: string }) => <p className="text-[13px] text-muted-foreground">Couldn&apos;t load {what}. Try refreshing.</p>;

/** One line of the day's numbers: a label, the figure (or a prompt) and one action when it applies. */
function Line({ label, children, action }: { label: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-border py-1.5">
      <div className="min-w-0">
        <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
        <div className="text-[14px] tabular-nums">{children}</div>
      </div>
      {action}
    </div>
  );
}

/**
 * The day at a glance. Rings: activities done (always), protein against the minimum target and
 * water against its target (each only when a target exists). `weekPct` holds the stored plan
 * percentage for the seven days from `weekStart`; null where no plan exists. The viewed day always
 * uses live figures so optimistic changes show immediately; other days of the strip carry only the
 * plan share (scaled onto this day's goal). Below: nutrition, sleep, steps and recovery lines,
 * where "not logged" is shown as a prompt, never as zero.
 */
export function TodayNumbers({
  date,
  today,
  weekStart,
  weekPct,
  summary,
  countable,
  extras,
  waterMl,
  onVacation = false,
  onSleep,
  onSteps,
  onCheckIn,
}: {
  date: string;
  today: string;
  weekStart: string;
  weekPct: (number | null)[];
  summary: DaySummary<ActivityView>;
  /** Activities that count towards the day: everything except skipped and not-yet-started optional ones. */
  countable: number;
  extras: TodayExtras;
  /** Live (optimistic) water total for the viewed day; null when nutrition could not be loaded. */
  waterMl: number | null;
  /** The day is inside a vacation: the plan isn't counted (no "x of y done"). */
  onVacation?: boolean;
  onSleep: () => void;
  onSteps: () => void;
  onCheckIn: () => void;
}) {
  const router = useRouter();
  const { nutrition, sleep, steps, checkIn, pain } = extras;
  // Optional activities not yet started: shown, but not owed.
  const optional = onVacation ? 0 : summary.total - summary.skipped - countable;
  const canLog = date <= today;

  const n = nutrition.ok ? nutrition.data : null;
  const inputs = useMemo(
    () => ({
      planDone: summary.completed,
      planCountable: countable,
      proteinG: n ? n.proteinG : null,
      proteinMinG: n ? n.proteinMinG : null,
      waterMl,
      waterTargetMl: n ? n.waterTargetMl : null,
    }),
    [summary.completed, countable, n, waterMl],
  );
  const goals = useMemo(() => buildRingGoals(inputs), [inputs]);
  const days = useMemo(
    () =>
      buildRingDays({
        weekDates: Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
        weekPct,
        viewed: date,
        goals,
        live: buildRingValues(inputs),
        labelFor: (key) => ({
          label: LETTER[new Date(`${key}T00:00:00Z`).getUTCDay()] ?? "",
          title: longDateLabel(key),
        }),
      }),
    [date, goals, inputs, weekPct, weekStart],
  );

  const sleepText = sleep.ok ? sleepLine(sleep.data.night, sleep.data.targets) : null;
  const stepsText = steps.ok ? stepsLine(steps.data.day?.steps ?? null, steps.data.target) : null;
  const recoveryText = checkIn.ok ? recoveryLine(checkIn.data) : null;
  const warnings = pain.ok ? pain.data : [];

  return (
    <section aria-label="Today's numbers" className="space-y-3">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{date === today ? "Today" : "This day"}</h2>
      <ActivityRings goals={goals} days={days} value={date} onValueChange={(key) => router.push(key === today ? "/today" : `/today?date=${key}`)} />
      <p className="text-[13px] text-muted-foreground tabular-nums">
        {onVacation ? "On vacation: the plan isn't counted" : countable > 0 ? `${summary.completed} of ${countable} done` : "Nothing counted yet"}
        {!onVacation && summary.skipped > 0 ? ` · ${summary.skipped} skipped` : ""}
        {optional > 0 ? ` · ${optional} optional` : ""}
      </p>

      {warnings.length > 0 && (
        <Alert
          tone="warning"
          title="Something to look after"
          action={
            <Link
              href="/me/recovery"
              className="inline-flex min-h-11 items-center rounded-full px-3 text-[14px] font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              Open recovery
            </Link>
          }
        >
          {warnings[0]?.message}
          {warnings.length > 1 ? ` (${warnings.length - 1} more.)` : ""} If it keeps going, a physio or doctor can help.
        </Alert>
      )}
      {!pain.ok && <Unavailable what="pain notes" />}

      {nutrition.ok ? (
        <MacroMini
          kcal={nutrition.data.kcal}
          kcalTarget={nutrition.data.kcalTarget}
          proteinG={nutrition.data.proteinG}
          proteinMinG={nutrition.data.proteinMinG}
          proteinMaxG={nutrition.data.proteinMaxG}
          href={date === today ? "/nutrition" : `/nutrition?date=${date}`}
        />
      ) : (
        <Unavailable what="nutrition" />
      )}

      <div>
        <Line
          label="Sleep"
          action={
            canLog && sleep.ok ? (
              <Button variant="ghost" className="min-h-11" onClick={onSleep}>
                {sleepText ? "Edit" : "Log"}
              </Button>
            ) : undefined
          }
        >
          {!sleep.ok ? <Unavailable what="sleep" /> : (sleepText ?? <span className="text-muted-foreground">{date === today ? "Log last night" : "Not logged"}</span>)}
        </Line>
        <Line
          label="Steps"
          action={
            canLog && steps.ok ? (
              <Button variant="ghost" className="min-h-11" onClick={onSteps}>
                {stepsText ? "Edit" : "Log steps"}
              </Button>
            ) : undefined
          }
        >
          {!steps.ok ? <Unavailable what="steps" /> : stepsText ? stepsText : <span className="text-muted-foreground">—</span>}
        </Line>
        <Line
          label="Recovery"
          action={
            canLog && checkIn.ok ? (
              <Button variant="ghost" className="min-h-11" onClick={onCheckIn}>
                {recoveryText ? "Edit" : "Check in"}
              </Button>
            ) : undefined
          }
        >
          {!checkIn.ok ? <Unavailable what="your check-in" /> : (recoveryText ?? <span className="text-muted-foreground">Not checked in</span>)}
        </Line>
      </div>
    </section>
  );
}
