"use client";

import { Clock, RotateCcw, SkipForward } from "lucide-react";
import { useMemo } from "react";
import { Badge } from "@/components/badge";
import { Collapsible } from "@/components/collapsible";
import { SwipeActions, type SwipeAction } from "@/components/swipe-actions";
import { formatMinute } from "@/lib/time";
import { StatusLabel } from "../activity/status-label";
import type { ActivityOps } from "../activity/use-activity-ops";
import { CATEGORY_LABEL, type Category } from "../category-meta";
import {
  collapseFinished,
  deltaLabel,
  deltaMinutes,
  formatClock,
  isBackground,
  sortActivities,
  type ActivityView,
} from "./activity-model";

type RowProps = { activity: ActivityView; date: string; tz: string; ops: ActivityOps; onOpen: (id: string) => void };

function RowBody({ activity: a, date, tz, onOpen }: Omit<RowProps, "ops">) {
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
        <span className={`block truncate text-[15px] ${a.status === "skipped" ? "text-muted-foreground line-through" : "text-foreground"}`}>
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

function Row({ activity: a, date, tz, ops, onOpen }: RowProps) {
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

export function Timeline({
  activities,
  date,
  tz,
  ops,
  onOpen,
}: {
  activities: ActivityView[];
  date: string;
  tz: string;
  ops: ActivityOps;
  onOpen: (id: string) => void;
}) {
  const { visible, hidden } = useMemo(() => collapseFinished(sortActivities(activities)), [activities]);
  const hiddenNoun = hidden.every((a) => a.status === "completed") ? "completed" : "finished";

  const render = (a: ActivityView) => (
    <li key={a.id}>
      {isBackground(a) ? (
        <WorkBand activity={a} onOpen={onOpen} />
      ) : (
        <Row activity={a} date={date} tz={tz} ops={ops} onOpen={onOpen} />
      )}
    </li>
  );

  return (
    <ul className="border-t border-border">
      {hidden.length > 0 && (
        <li className="border-b border-border px-4">
          <Collapsible labels={{ closed: `Show ${hidden.length} ${hiddenNoun}`, open: `Hide ${hidden.length} ${hiddenNoun}` }} placement="top">
            <ul className="-mx-4">{hidden.map(render)}</ul>
          </Collapsible>
        </li>
      )}
      {visible.map(render)}
    </ul>
  );
}
