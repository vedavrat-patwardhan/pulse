"use client";

import { Check, Clock, RotateCcw, SkipForward } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Collapsible } from "@/components/collapsible";
import { SwipeActions, type SwipeAction } from "@/components/swipe-actions";
import { formatMinute, instantToLocalMinute } from "@/lib/time";
import { plannedCompletionWindow } from "@/modules/day/domain/status";
import type { WaterLogView } from "@/modules/nutrition/types";
import { StatusLabel } from "../activity/status-label";
import { useChanged } from "../activity/use-changed";
import type { ActivityOps } from "../activity/use-activity-ops";
import { CATEGORY_LABEL, type Category } from "../category-meta";
import { KIND_LABEL, sessionHref } from "../training/routes";
import { formatDuration } from "../training/format";
import { isTrainingCategory } from "../training/start-session-button";
import { loggedForMeal, mealLogHref, mealTypeForActivity, type MealSummary } from "./today-model";
import type { TodayPayload } from "./load-today";
import { RoutineDetails, WorkoutRow } from "./timeline-workout";
import { workoutMinute, workoutSlot, type TimelineExercise, type TimelineWorkout } from "./timeline-workout-model";
import {
  collapseFinished,
  deltaLabel,
  deltaMinutes,
  durationLabel,
  formatClock,
  isBackground,
  sortActivities,
  type ActivityView,
} from "./activity-model";

type RowProps = {
  activity: ActivityView;
  date: string;
  tz: string;
  now: Date;
  ops: ActivityOps;
  onOpen: (id: string) => void;
  meals: readonly MealSummary[];
};

const LINK =
  "inline-flex min-h-11 items-center font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

/** Under a row, aligned with its title: a workout's session state or a meal's logged totals, each with its link. */
function RowExtras({ activity: a, date, meals }: Pick<RowProps, "activity" | "date" | "meals">) {
  if (a.status === "skipped") return null;
  if (isTrainingCategory(a.category) && a.trainingSessionId) {
    const live = a.status === "in_progress" || a.status === "paused";
    const done = a.status === "completed";
    if (!live && !done) return null;
    return (
      <p className="flex flex-wrap items-center gap-x-2 pl-[60px] text-[12.5px] text-muted-foreground tabular-nums">
        <Badge size="sm" tone={live ? "primary" : "success"}>
          {live ? "Workout in progress" : "Workout done"}
        </Badge>
        {done && a.actualDurationMin !== null && <span>{durationLabel(a.actualDurationMin)}</span>}
        <Link href={live ? sessionHref(a.category, a.trainingSessionId) : `/train/history/${a.trainingSessionId}`} className={LINK}>
          {live ? "Open" : "View"}
        </Link>
      </p>
    );
  }
  const type = mealTypeForActivity(a);
  if (type) {
    const logged = loggedForMeal(a, meals);
    return (
      <p className="flex flex-wrap items-center gap-x-2 pl-[60px] text-[12.5px] text-muted-foreground tabular-nums">
        <span>{logged ? `${Math.round(logged.kcal)} kcal · ${Math.round(logged.proteinG)} g protein` : "Not logged"}</span>
        <Link href={mealLogHref(type, date)} className={LINK}>
          {logged ? "Edit" : "Log"}
        </Link>
      </p>
    );
  }
  return null;
}

function RowBody({ activity: a, date, tz, onOpen }: Pick<RowProps, "activity" | "date" | "tz" | "onOpen">) {
  const delta = deltaMinutes(a, date, tz);
  const start = a.actualStartAt ? formatClock(a.actualStartAt, tz) : formatMinute(a.plannedStartMinute);
  const duration = a.actualStartAt ? a.actualDurationMin : a.plannedEndMinute - a.plannedStartMinute;
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      className="flex min-h-11 w-full cursor-pointer items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span className="w-12 shrink-0 pt-0.5 text-[13px] text-muted-foreground tabular-nums">{start}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] [overflow-wrap:anywhere] transition-colors duration-200 motion-reduce:transition-none sm:truncate ${a.status === "skipped" ? "text-muted-foreground line-through" : "text-foreground"}`}>
          {a.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
          <span>{CATEGORY_LABEL[a.category as Category]}</span>
          {duration !== null && <span>{durationLabel(duration)}</span>}
          {a.actualEndAt && <span>Ended {formatClock(a.actualEndAt, tz)}</span>}
          {delta !== null && delta !== 0 && <span>Planned {formatMinute(a.plannedStartMinute)} ({deltaLabel(delta)})</span>}
          {a.rescheduledCount > 0 && (
            <Badge size="sm" outline>
              Rescheduled
            </Badge>
          )}
        </span>
      </span>
    </button>
  );
}

function MarkCompleted({ activity, date, tz, now, ops, className }: Pick<RowProps, "activity" | "date" | "tz" | "now" | "ops"> & { className?: string }) {
  if (!plannedCompletionWindow(activity, date, tz, now)) return null;
  return (
    <Button variant="link" size="sm" className={`min-h-11 ${className ?? ""}`} icon={<Check aria-hidden />}
      aria-label={`Mark completed, ${activity.title}`} onClick={() => void ops.completeAsPlanned(activity)} disabled={ops.pending}>
      Mark completed
    </Button>
  );
}

function Row({ activity: a, date, tz, now, ops, onOpen, meals }: RowProps) {
  const trailing: SwipeAction[] = [];
  if (a.status === "upcoming" || a.status === "paused") {
    trailing.push({
      id: "reschedule",
      label: "Move +15m",
      icon: <Clock aria-hidden />,
      tone: "primary",
      onAction: async () => {
        // Later than +15 may cross midnight; the server validates the range.
        if (!(await ops.reschedule(a, a.plannedStartMinute + 15, a.plannedEndMinute + 15))) throw new Error("failed");
      },
    });
  }
  if (a.status === "upcoming" || a.status === "paused" || a.status === "in_progress") {
    trailing.push({
      id: "skip",
      label: "Skip",
      icon: <SkipForward aria-hidden />,
      tone: "neutral",
      onAction: async () => {
        if (!(await ops.skip(a))) throw new Error("failed");
      },
    });
  }
  if (a.status === "completed" || a.status === "skipped") {
    trailing.push({
      id: "reopen",
      label: "Reopen",
      icon: <RotateCcw aria-hidden />,
      tone: "neutral",
      onAction: async () => {
        if (!(await ops.reopen(a))) throw new Error("failed");
      },
    });
  }
  return (
    <SwipeActions
      label={a.title}
      trailing={trailing}
      meta={<StatusLabel status={a.status} />}
    >
      <RowBody activity={a} date={date} tz={tz} onOpen={onOpen} />
      <RowExtras activity={a} date={date} meals={meals} />
      <MarkCompleted activity={a} date={date} tz={tz} now={now} ops={ops} className="ml-[60px]" />
    </SwipeActions>
  );
}

function WorkBand({ activity: a, onOpen }: { activity: ActivityView; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      className="flex min-h-11 w-full cursor-pointer items-center gap-3 border-b border-border bg-muted/50 px-4 py-2 text-left text-[13px] text-muted-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span className="w-12 shrink-0">{formatMinute(a.plannedStartMinute)}</span>
      <span className="min-w-0 flex-1 truncate">
        {a.title} · until {formatMinute(a.plannedEndMinute)}
      </span>
      {a.status === "completed" ? <StatusLabel status={a.status} /> : <span className="text-[12px]">Background</span>}
    </button>
  );
}

/** A status change settles with a soft highlight. */
function Item(props: RowProps) {
  const { activity: a, date, tz, now, ops, onOpen } = props;
  const changed = useChanged(a.status);
  return (
    <li className="relative">
      {isBackground(a) ? (
        <>
          <WorkBand activity={a} onOpen={onOpen} />
          <MarkCompleted activity={a} date={date} tz={tz} now={now} ops={ops} className="ml-[76px]" />
        </>
      ) : <Row {...props} />}
      {changed && <span key={a.status} aria-hidden className="motion-settle pointer-events-none absolute inset-0" />}
    </li>
  );
}

/** A row that has just moved into the collapsed "completed" group: its height eases to zero, then it is gone. */
function Leaving({ activity: a }: { activity: ActivityView }) {
  return (
    <li aria-hidden className="motion-collapse">
      <div className="min-h-0 overflow-hidden">
        <div className="flex min-h-11 items-start gap-3 px-4 py-3 text-[15px] text-muted-foreground">
          <span className="w-12 shrink-0 text-[13px] tabular-nums">{formatMinute(a.plannedStartMinute)}</span>
          <span className="truncate">{a.title}</span>
        </div>
      </div>
    </li>
  );
}

export function Timeline({
  activities,
  date,
  today,
  tz,
  now,
  ops,
  onOpen,
  meals,
  waterLogs,
  workout,
  routine,
  history,
}: {
  activities: ActivityView[];
  date: string;
  today: string;
  tz: string;
  now: Date;
  ops: ActivityOps;
  onOpen: (id: string) => void;
  meals: readonly MealSummary[];
  waterLogs: readonly WaterLogView[];
  workout: TimelineWorkout | null;
  routine: Record<string, TimelineExercise[]>;
  history: Extract<TodayPayload, { kind: "day" }>["history"];
}) {
  const { visible, hidden } = useMemo(() => collapseFinished(sortActivities(activities).sort((a, b) =>
    rowMinute(a, date, tz) - rowMinute(b, date, tz)
  )), [activities, date, tz]);
  const hiddenNoun = hidden.every((a) => a.status === "completed") ? "completed" : "finished";

  // Rows that newly join the collapsed group are kept for one more beat and folded away,
  // instead of vanishing from under the user's finger.
  const [seenHidden, setSeenHidden] = useState(() => new Set(hidden.map((a) => a.id)));
  const [leaving, setLeaving] = useState<ActivityView[]>([]);
  const fresh = hidden.filter((a) => !seenHidden.has(a.id));
  if (fresh.length > 0) {
    setSeenHidden(new Set(hidden.map((a) => a.id)));
    setLeaving((l) => [...l, ...fresh]);
  }
  useEffect(() => {
    if (leaving.length === 0) return;
    const timer = window.setTimeout(() => setLeaving([]), 300);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  const item = (a: ActivityView) => (
    <Item key={a.id} activity={a} date={date} tz={tz} now={now} ops={ops} onOpen={onOpen} meals={meals} />
  );
  const slot = workout ? workoutSlot(activities, workout) : undefined;
  const minute = workout ? workoutMinute(activities, workout, slot) : null;
  const linked = workout?.session && activities.some((block) => block.trainingSessionId === workout.session?.id);
  const matched = activities.find((block) => block.id === slot);
  const sameKind = matched?.category === workout?.kind;
  const finishedSlot = matched?.status === "skipped" || (sameKind && matched?.status === "completed");
  const planned = workout && !linked && (workout.session?.status === "in_progress" || (!workout.session && !finishedSlot))
    ? <WorkoutRow key="workout" workout={workout} minute={minute} date={date} today={today}
        activityId={sameKind ? matched?.id : undefined} onEdit={matched && sameKind ? () => onOpen(matched.id) : undefined}
        completion={!workout.session && matched && sameKind ? <MarkCompleted activity={matched} date={date} tz={tz} now={now} ops={ops} /> : undefined} />
    : null;
  const shown = planned && slot ? visible.filter((block) => block.id !== slot) : visible;
  const linkedWorkouts = new Set(activities.map((block) => block.trainingSessionId).filter(Boolean));
  const rows = [
    ...shown.map((block) => ({
      minute: rowMinute(block, date, tz),
      content: <Fragment key={block.id}>
        {item(block)}
        {block.status === "upcoming" && block.id !== slot && !!routine[block.category]?.length && (
          <li className="border-b border-border py-1 pr-3 pl-[72px] sm:pl-[76px]">
            <RoutineDetails block={block} exercises={routine[block.category]} />
          </li>
        )}
      </Fragment>,
    })),
    ...waterLogs.map((entry) => ({
      minute: instantToLocalMinute(new Date(entry.loggedAt), date, tz),
      content: <li key={`water-${entry.id}`} className="flex gap-3 border-b border-border px-4 py-3">
        <time dateTime={entry.loggedAt} className="w-12 shrink-0 text-[13px] text-muted-foreground tabular-nums">
          {formatClock(new Date(entry.loggedAt), tz)}
        </time>
        <div><p className="text-[15px]">{entry.amountMl} mL water</p><p className="text-[12.5px] text-muted-foreground">Logged</p></div>
      </li>,
    })),
    ...history.filter((entry) => !linkedWorkouts.has(entry.id)).map((entry) => ({
      minute: instantToLocalMinute(new Date(entry.startedAt), date, tz),
      content: <li key={`history-${entry.id}`} className="border-b border-border px-4 py-3">
        <Link href={`/train/history/${entry.id}`} className="flex gap-3 text-sm hover:underline">
          <time dateTime={entry.startedAt} className="w-12 shrink-0 text-[13px] text-muted-foreground tabular-nums">
            {formatClock(new Date(entry.startedAt), tz)}
          </time>
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="block font-medium">{entry.name ?? KIND_LABEL[entry.kind]}</span>
            <span className="text-muted-foreground">{formatDuration(entry.durationSec)}</span>
          </span>
        </Link>
      </li>,
    })),
    ...(planned ? [{ minute: minute ?? Infinity, content: planned }] : []),
  ].sort((a, b) => a.minute - b.minute);

  return (
    <ul className="border-t border-border">
      {hidden.length > 0 && (
        <li className="border-b border-border px-4">
          <Collapsible labels={{ closed: `Show ${hidden.length} ${hiddenNoun}`, open: `Hide ${hidden.length} ${hiddenNoun}` }} placement="top">
            <ul className="-mx-4">{hidden.map(item)}</ul>
          </Collapsible>
        </li>
      )}
      {leaving.map((a) => (
        <Leaving key={`leaving-${a.id}`} activity={a} />
      ))}
      {rows.map((row) => row.content)}
    </ul>
  );
}

function rowMinute(activity: ActivityView, date: string, tz: string) {
  return activity.actualStartAt ? instantToLocalMinute(activity.actualStartAt, date, tz) : activity.plannedStartMinute;
}
