"use client";

import { Clock, RotateCcw, SkipForward } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/badge";
import { Collapsible } from "@/components/collapsible";
import { SwipeActions, type SwipeAction } from "@/components/swipe-actions";
import { formatMinute } from "@/lib/time";
import { StatusLabel } from "../activity/status-label";
import { useChanged } from "../activity/use-changed";
import type { ActivityOps } from "../activity/use-activity-ops";
import { CATEGORY_LABEL, type Category } from "../category-meta";
import { sessionHref } from "../training/routes";
import { isTrainingCategory } from "../training/start-session-button";
import { loggedForMeal, mealLogHref, mealTypeForActivity, type MealSummary } from "./today-model";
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
  const actual = a.actualStartAt
    ? `${formatClock(a.actualStartAt, tz)}${a.actualEndAt ? ` → ${formatClock(a.actualEndAt, tz)}` : " →"}`
    : null;
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      aria-label={`Open ${a.title}`}
      className="flex min-h-11 w-full cursor-pointer items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span className="w-12 shrink-0 pt-0.5 text-[13px] text-muted-foreground tabular-nums">{formatMinute(a.plannedStartMinute)}</span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[15px] transition-colors duration-200 motion-reduce:transition-none ${a.status === "skipped" ? "text-muted-foreground line-through" : "text-foreground"}`}>
          {a.title}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted-foreground tabular-nums">
          <span>{CATEGORY_LABEL[a.category as Category]}</span>
          {actual && <span className="text-foreground">{actual}</span>}
          {delta !== null && <span className="text-foreground">{deltaLabel(delta)}</span>}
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

function Row({ activity: a, date, tz, ops, onOpen, meals }: RowProps) {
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
    </SwipeActions>
  );
}

function WorkBand({ activity: a, onOpen }: { activity: ActivityView; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(a.id)}
      aria-label={`Open ${a.title}`}
      className="flex min-h-11 w-full cursor-pointer items-center gap-3 border-b border-border bg-muted/50 px-4 py-2 text-left text-[13px] text-muted-foreground tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <span className="w-12 shrink-0">{formatMinute(a.plannedStartMinute)}</span>
      <span className="min-w-0 flex-1 truncate">
        {a.title} · until {formatMinute(a.plannedEndMinute)}
      </span>
      <span className="text-[12px]">Background</span>
    </button>
  );
}

/** One timeline entry. Rises in on first paint (staggered for the first six); a status change settles with a soft highlight. */
function Item({ activity: a, index, date, tz, ops, onOpen, meals }: RowProps & { index: number }) {
  const changed = useChanged(a.status);
  return (
    <li className="motion-rise relative" style={{ "--i": index } as React.CSSProperties}>
      {isBackground(a) ? <WorkBand activity={a} onOpen={onOpen} /> : <Row activity={a} date={date} tz={tz} ops={ops} onOpen={onOpen} meals={meals} />}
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
  tz,
  ops,
  onOpen,
  meals,
}: {
  activities: ActivityView[];
  date: string;
  tz: string;
  ops: ActivityOps;
  onOpen: (id: string) => void;
  meals: readonly MealSummary[];
}) {
  const { visible, hidden } = useMemo(() => collapseFinished(sortActivities(activities)), [activities]);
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

  const item = (a: ActivityView, index: number) => (
    <Item key={a.id} activity={a} index={index} date={date} tz={tz} ops={ops} onOpen={onOpen} meals={meals} />
  );

  return (
    <ul className="border-t border-border">
      {hidden.length > 0 && (
        <li className="border-b border-border px-4">
          <Collapsible labels={{ closed: `Show ${hidden.length} ${hiddenNoun}`, open: `Hide ${hidden.length} ${hiddenNoun}` }} placement="top">
            <ul className="-mx-4">{hidden.map((a) => item(a, 0))}</ul>
          </Collapsible>
        </li>
      )}
      {leaving.map((a) => (
        <Leaving key={`leaving-${a.id}`} activity={a} />
      ))}
      {visible.map((a, i) => item(a, i))}
    </ul>
  );
}
