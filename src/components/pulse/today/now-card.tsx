"use client";

import { Check, ChevronRight, ClipboardCheck, Pause, Play, Utensils } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { TextMorph } from "@/components/text-morph";
import { NumberRoll } from "@/components/number-roll";
import { formatMinute } from "@/lib/time";
import type { DaySummary } from "@/modules/day/domain/summary";
import { isTrainingCategory, StartSessionButton } from "../training/start-session-button";
import { StatusLabel } from "../activity/status-label";
import type { ActivityOps } from "../activity/use-activity-ops";
import { CATEGORY_LABEL, type Category } from "../category-meta";
import { formatClock, type ActivityView } from "./activity-model";
import { LiveTimer } from "./live-timer";
import { mealLogHref, mealTypeForActivity, trainingActionLabel } from "./today-model";
import { MEAL_LABEL } from "@/modules/nutrition/domain/nutrition";

const BTN = "min-h-11";

type Props = {
  current: ActivityView | null;
  /** The upcoming activity to offer when nothing is running. */
  next: ActivityView | null;
  /** True when `next` is already past its planned end. */
  nextIsLate: boolean;
  /** The activity after `current`/`next`, for the "Next" line. */
  following: ActivityView | null;
  summary: DaySummary<ActivityView>;
  isToday: boolean;
  tz: string;
  ops: ActivityOps;
  onOpen: (id: string) => void;
  date: string;
  /** The training session in progress, if any; `activity` is the planned activity linked to it. */
  activeWorkout: { href: string; activity: ActivityView | null } | null;
  /** Pain-guard advice for a planned run, shown quietly under it. */
  runGuardMessage: string | null;
  onCheckIn: (a: ActivityView) => void;
};

const planned = (a: ActivityView) => `${formatMinute(a.plannedStartMinute)}–${formatMinute(a.plannedEndMinute)}`;

export function NowCard({ current, next, nextIsLate, following, summary, isToday, tz, ops, onOpen, date, activeWorkout, runGuardMessage, onCheckIn }: Props) {
  const router = useRouter();
  if (!isToday) {
    return (
      <section aria-label="Day summary" className="rounded-[10px] border border-border bg-card p-5">
        <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Day summary</p>
        <p className="mt-2 font-display text-[28px] leading-tight tabular-nums">
          <NumberRoll value={summary.completed} locales="en-GB" duration={500} /> of {summary.total} completed
        </p>
        <p className="mt-1 text-[14px] text-muted-foreground">
          {summary.skipped > 0 ? `${summary.skipped} skipped. ` : ""}
          {summary.pending > 0 ? `${summary.pending} still open.` : "Nothing left open."}
        </p>
      </section>
    );
  }

  const focus = current ?? next;
  if (!focus) {
    return (
      <section aria-label="Now" className="rounded-[10px] border border-border bg-card p-5">
        <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Now</p>
        <p className="mt-2 font-display text-[28px] leading-tight">
          <TextMorph animateWidth={false}>{summary.total === 0 ? "Nothing planned" : "The plan is done"}</TextMorph>
        </p>
        <p className="mt-1 text-[14px] text-muted-foreground">
          {summary.total === 0
            ? "Add an activity when you are ready."
            : `${summary.completed} completed${summary.skipped > 0 ? `, ${summary.skipped} skipped` : ""}. Rest well.`}
        </p>
      </section>
    );
  }

  const label = current ? "Now" : nextIsLate ? "Still open" : "Next";
  const category = CATEGORY_LABEL[focus.category as Category];
  const training = isTrainingCategory(focus.category);
  const mealType = mealTypeForActivity(focus);
  const isCheckIn = focus.category === "check_in";
  const resuming = focus.status === "in_progress" || focus.status === "paused" || focus.trainingSessionId !== null;

  return (
    <section aria-label={label} className="rounded-[10px] border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">
          <TextMorph>{label}</TextMorph>
        </p>
        {current ? (
          <Badge tone={current.status === "paused" ? "warning" : "primary"} size="sm" icon={<StatusIcon paused={current.status === "paused"} />}>
            {current.status === "paused" ? "Paused" : "In progress"}
          </Badge>
        ) : (
          <StatusLabel status="upcoming" className="text-[12px] text-muted-foreground" />
        )}
      </div>

      <h2 className="mt-2 font-display text-[28px] leading-tight [overflow-wrap:anywhere]">
        {focus.title}
      </h2>
      <p className="mt-1 text-[14px] text-muted-foreground tabular-nums">
        <TextMorph animateWidth={false}>
          {`${category} · planned ${planned(focus)}${current?.actualStartAt ? ` · started ${formatClock(current.actualStartAt, tz)}` : ""}`}
        </TextMorph>
      </p>

      {current && !training && <LiveTimer activity={current} className="mt-4 block text-[40px] leading-none" />}

      {isToday && activeWorkout && (
        <p className="mt-4 flex flex-wrap items-center gap-x-2 text-[14px] text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">Workout in progress</span>
          {activeWorkout.activity && (
            <>
              <span aria-hidden>·</span>
              <LiveTimer activity={activeWorkout.activity} className="text-[14px] text-foreground" />
            </>
          )}
          <span aria-hidden>·</span>
          <Link
            href={activeWorkout.href}
            className="inline-flex min-h-11 items-center font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            Open
          </Link>
        </p>
      )}
      {training && focus.category === "run" && runGuardMessage && (
        <p className="mt-3 text-[13px] text-muted-foreground">{runGuardMessage}</p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {training ? (
          <>
            <StartSessionButton
              activityId={focus.id}
              category={focus.category}
              label={trainingActionLabel(focus.category, resuming)}
              variant="primary"
              className={BTN}
            />
            {current && (
              <Button variant="secondary" className={BTN} icon={<Check aria-hidden className="size-4" />} onClick={() => void ops.complete(current)}>
                Complete
              </Button>
            )}
          </>
        ) : mealType ? (
          <>
            <Button variant="primary" className={BTN} icon={<Utensils aria-hidden className="size-4" />} onClick={() => router.push(mealLogHref(mealType, date))}>
              Log {MEAL_LABEL[mealType].toLowerCase()}
            </Button>
            <Button
              variant="secondary"
              className={BTN}
              icon={<Check aria-hidden className="size-4" />}
              onClick={() => void (current ? ops.complete(current) : ops.completeNow(focus))}
            >
              Done
            </Button>
          </>
        ) : isCheckIn ? (
          <>
            <Button variant="primary" className={BTN} icon={<ClipboardCheck aria-hidden className="size-4" />} onClick={() => onCheckIn(focus)}>
              Check in
            </Button>
            <Button variant="secondary" className={BTN} icon={<Check aria-hidden className="size-4" />} onClick={() => void (current ? ops.complete(current) : ops.completeNow(focus))}>
              Done
            </Button>
          </>
        ) : current ? (
          <>
            {current.status === "paused" ? (
              <Button variant="secondary" className={BTN} icon={<Play aria-hidden className="size-4" />} onClick={() => void ops.resume(current)}>
                Resume
              </Button>
            ) : (
              <Button variant="secondary" className={BTN} icon={<Pause aria-hidden className="size-4" />} onClick={() => void ops.pause(current)}>
                Pause
              </Button>
            )}
            <Button variant="primary" className={`${BTN} motion-fade`} icon={<Check aria-hidden className="size-4" />} onClick={() => void ops.complete(current)}>
              Complete
            </Button>
          </>
        ) : (
          <Button variant="primary" className={BTN} icon={<Play aria-hidden className="size-4" />} onClick={() => void ops.start(focus)}>
            Start
          </Button>
        )}
        <Button variant="ghost" className={BTN} trailingIcon={<ChevronRight aria-hidden className="size-4" />} onClick={() => onOpen(focus.id)}>
          Open detail
        </Button>
      </div>

      {following && (
        <p className="mt-4 border-t border-border pt-3 text-[13px] text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
          Next: {following.title} {formatMinute(following.plannedStartMinute)}
        </p>
      )}
    </section>
  );
}

function StatusIcon({ paused }: { paused: boolean }) {
  return paused ? <Pause aria-hidden className="size-3" /> : <Play aria-hidden className="size-3" />;
}
