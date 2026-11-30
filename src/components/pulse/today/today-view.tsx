"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { instantToLocalMinute } from "@/lib/time";
import { pickDriftPrompt } from "@/modules/day/domain/overdue";
import { detectDrift } from "@/modules/day/domain/shift";
import { summarizeDay } from "@/modules/day/domain/summary";
import { ActivitySheet } from "../activity/activity-sheet";
import { CatchUpSheet } from "../activity/catch-up-sheet";
import { ShiftDialog } from "../activity/shift-dialog";
import { useActivityOps } from "../activity/use-activity-ops";
import { useNow } from "../use-now";
import { AddActivitySheet } from "./add-activity-sheet";
import { sortActivities, type ActivityView } from "./activity-model";
import { NowCard } from "./now-card";
import { QuickLog } from "./quick-log";
import { TodayNumbers } from "./today-numbers";
import { Timeline } from "./timeline";

type Props = {
  date: string;
  today: string;
  tz: string;
  activities: ActivityView[];
  /** Server clock, used until the client clock is available. */
  nowMinute: number;
  weekStart: string;
  weekPct: (number | null)[];
};

export function TodayView({ date, today, tz, activities: initial, nowMinute: serverNow, weekStart, weekPct }: Props) {
  const { activities, ops } = useActivityOps(initial);
  const now = useNow();
  const isToday = date === today;
  const nowMinute = now ? instantToLocalMinute(now, date, tz) : serverNow;

  const [selected, setSelected] = useState<{ id: string | null; open: boolean }>({ id: null, open: false });
  const [adding, setAdding] = useState(false);
  const [shift, setShift] = useState({ open: false, key: 0 });
  // The list is captured when Review is pressed, so the sheet does not empty out while it closes after applying.
  const [catchUp, setCatchUp] = useState<{ open: boolean; items: ActivityView[] }>({ open: false, items: [] });

  const sorted = useMemo(() => sortActivities(activities), [activities]);
  const summary = useMemo(() => summarizeDay(sorted, nowMinute), [sorted, nowMinute]);
  const drift = isToday ? detectDrift({ activities: sorted, nowMinute }) : 0;
  const overdue = isToday ? summary.overdue : [];
  const prompt = pickDriftPrompt({ drift, overdueCount: overdue.length });
  // Optional activities are not counted as owed, so they do not count as "countable" for the ring either.
  const countable = sorted.length - summary.skipped - sorted.filter((a) => a.isOptional && a.status === "upcoming").length;

  const focus = summary.current ?? summary.next ?? (isToday ? (summary.overdue[0] ?? null) : null);
  const nextForQuick = summary.next ?? (isToday ? (summary.overdue[0] ?? null) : null);
  const following = focus
    ? (sorted.find(
        (a) => a.id !== focus.id && a.status === "upcoming" && a.plannedStartMinute >= focus.plannedStartMinute && a.category !== "work",
      ) ?? null)
    : null;

  const open = (id: string) => setSelected({ id, open: true });
  const selectedActivity = activities.find((a) => a.id === selected.id) ?? null;
  const openShift = () => setShift((s) => ({ open: true, key: s.key + 1 }));
  const openCatchUp = () => setCatchUp({ open: true, items: overdue });

  const toolbar = (
    <>
      <AddActivitySheet open={adding} onOpenChange={setAdding} date={date} nowMinute={nowMinute} ops={ops} />
    </>
  );

  if (activities.length === 0) {
    return (
      <>
        <EmptyState
          scene="inbox"
          title="No plan for this day"
          description="Apply a template in Plan to fill the day with your routine, or add a single activity."
          action={
            <Link
              href="/plan"
              className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              Open Plan
            </Link>
          }
          secondaryAction={{ label: "Add activity", onAction: () => setAdding(true) }}
          className="mt-8"
        />
        {toolbar}
      </>
    );
  }

  return (
    <div className="motion-fade">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-10">
        <div className="space-y-8 lg:col-start-1">
          <NowCard
            current={summary.current}
            next={summary.current ? null : focus}
            nextIsLate={!summary.current && !summary.next && focus !== null}
            following={following}
            summary={summary}
            isToday={isToday}
            tz={tz}
            ops={ops}
            onOpen={open}
          />
          {prompt === "catch-up" && (
            <Alert
              tone="info"
              title={`${overdue.length} earlier ${overdue.length === 1 ? "activity wasn't" : "activities weren't"} logged`}
              action={
                <Button variant="secondary" className="min-h-11" onClick={openCatchUp}>
                  Review
                </Button>
              }
            >
              Mark what you did and skip the rest, so today reflects what really happened.
            </Alert>
          )}
          {prompt === "shift" && (
            <Alert
              tone="warning"
              title={`You're ${drift} min behind.`}
              action={
                <Button variant="secondary" className="min-h-11" onClick={openShift}>
                  Adjust day
                </Button>
              }
            >
              Shift the rest of the day?
            </Alert>
          )}
          <QuickLog next={nextForQuick} isToday={isToday} ops={ops} onAdd={() => setAdding(true)} />
        </div>

        <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <TodayNumbers date={date} today={today} weekStart={weekStart} weekPct={weekPct} summary={summary} countable={countable} />
        </aside>

        <section aria-label="Timeline" className="lg:col-start-1">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Timeline</h2>
            {isToday && summary.pending > 0 && (
              <Button variant="ghost" className="-mr-3 min-h-11" onClick={openShift}>
                Adjust
              </Button>
            )}
          </div>
          <Timeline activities={activities} date={date} tz={tz} ops={ops} onOpen={open} />
        </section>
      </div>

      <ActivitySheet
        activity={selectedActivity}
        open={selected.open}
        onOpenChange={(o) => setSelected((s) => ({ ...s, open: o }))}
        date={date}
        tz={tz}
        ops={ops}
      />
      <CatchUpSheet
        open={catchUp.open}
        onOpenChange={(o) => setCatchUp((c) => ({ ...c, open: o }))}
        date={date}
        items={catchUp.items}
        ops={ops}
      />
      <ShiftDialog
        key={shift.key}
        open={shift.open}
        onOpenChange={(o) => setShift((s) => ({ ...s, open: o }))}
        date={date}
        drift={drift}
        activities={activities}
      />
      {toolbar}
    </div>
  );
}
