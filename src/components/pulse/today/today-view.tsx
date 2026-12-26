"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Alert } from "@/components/alert";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { instantToLocalMinute } from "@/lib/time";
import { allowedActions } from "@/modules/day/domain/status";
import { pickDriftPrompt } from "@/modules/day/domain/overdue";
import { detectDrift } from "@/modules/day/domain/shift";
import { summarizeDay } from "@/modules/day/domain/summary";
import { ActivitySheet } from "../activity/activity-sheet";
import { CatchUpSheet } from "../activity/catch-up-sheet";
import { ShiftDialog } from "../activity/shift-dialog";
import { useActivityOps } from "../activity/use-activity-ops";
import { InstallPrompt } from "../install/install-prompt";
import { useWater } from "../nutrition/use-water";
import { CheckInSheet } from "../recovery/check-in-sheet";
import { PainLogSheet } from "../recovery/pain-log-sheet";
import { SleepSheet } from "../sleep/sleep-sheet";
import { StepsSheet } from "../steps/steps-sheet";
import { sessionHref } from "../training/routes";
import { useNow } from "../use-now";
import { AddActivitySheet } from "./add-activity-sheet";
import { sortActivities, type ActivityView } from "./activity-model";
import { NowCard } from "./now-card";
import { OfflineBanner } from "./offline-banner";
import { QuickLog } from "./quick-log";
import { mealTypeForMinute, quickLogFlags, type TodayExtras } from "./today-model";
import { TodayNumbers } from "./today-numbers";
import { VacationCard, type TodayVacation } from "./vacation-card";
import { GymPreview } from "./timeline-workout";
import { Timeline } from "./timeline";
import { workoutSlot, type TimelineExercise, type TimelineWorkout } from "./timeline-workout-model";
import type { TodayPayload } from "./load-today";

type Props = {
  date: string;
  today: string;
  tz: string;
  activities: ActivityView[];
  /** Server clock, used until the client clock is available. */
  nowMinute: number;
  serverNow: number;
  weekStart: string;
  weekPct: (number | null)[];
  extras: TodayExtras;
  /** The viewed day is inside this vacation: calm card instead of the Now card and catch-up prompts. */
  vacation: TodayVacation | null;
  gym?: TodayPayload["gym"];
  workout: TimelineWorkout | null;
  routine: Record<string, TimelineExercise[]>;
  history: Extract<TodayPayload, { kind: "day" }>["history"];
  onSelectDate: (date: string) => void;
};

const NO_LOGS: never[] = [];

export function TodayView({ date, today, tz, activities: initial, nowMinute: initialMinute, serverNow, weekStart, weekPct, extras, vacation, workout, gym = [], routine, history, onSelectDate }: Props) {
  const { activities, ops } = useActivityOps(initial, date, tz);
  const clientNow = useNow();
  const now = clientNow ?? new Date(serverNow);
  const isToday = date === today;
  const onVacation = vacation !== null;
  const nowMinute = clientNow ? instantToLocalMinute(clientNow, date, tz) : initialMinute;

  const [selected, setSelected] = useState<{ id: string | null; open: boolean }>({ id: null, open: false });
  const [editor, setEditor] = useState({ open: false, plannedOnly: false });
  const [sleepOpen, setSleepOpen] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const [painOpen, setPainOpen] = useState(false);
  // The check-in sheet may be tied to a planned check-in activity, which completes when the sheet saves.
  const [checkIn, setCheckIn] = useState<{ open: boolean; activityId: string | null }>({ open: false, activityId: null });
  const water = useWater(extras.nutrition.ok ? extras.nutrition.data.waterLogs : NO_LOGS, date, tz);
  const [shift, setShift] = useState({ open: false, key: 0 });
  // The list is captured when Review is pressed, so the sheet does not empty out while it closes after applying.
  const [catchUp, setCatchUp] = useState<{ open: boolean; items: ActivityView[] }>({ open: false, items: [] });

  const sorted = useMemo(() => sortActivities(activities), [activities]);
  const summary = useMemo(() => summarizeDay(sorted, nowMinute, { onVacation }), [sorted, nowMinute, onVacation]);
  const drift = isToday && !onVacation ? detectDrift({ activities: sorted, nowMinute }) : 0;
  const duplicateSlot = workout && workout.kind !== "rest" ? workoutSlot(sorted, workout) : undefined;
  const competingSlot = sorted.find((item) => item.id === duplicateSlot && item.category !== workout?.kind)?.id;
  const overdue = isToday ? summary.overdue.filter((item) => item.id !== competingSlot) : [];
  const prompt = pickDriftPrompt({ drift, overdueCount: overdue.length });
  // Optional activities are not counted as owed, so they do not count as "countable" for the ring either.
  const countable = onVacation ? 0 : sorted.length - summary.skipped - sorted.filter((a) => a.isOptional && a.status === "upcoming").length;

  const nextUp = summary.next?.id === competingSlot && competingSlot
    ? summarizeDay(sorted.filter((item) => item.id !== competingSlot), nowMinute, { onVacation }).next
    : summary.next;
  const focus = summary.current ?? nextUp ?? overdue[0] ?? null;
  const nextForQuick = nextUp ?? overdue[0] ?? null;
  const following = focus
    ? (sorted.find(
        (a) => a.id !== focus.id && a.status === "upcoming" && a.plannedStartMinute >= focus.plannedStartMinute && a.category !== "work",
      ) ?? null)
    : null;

  const openCheckIn = (activityId: string | null) => setCheckIn({ open: true, activityId });
  // A pending check-in activity opens the check-in itself; anything else opens its detail.
  const open = (id: string) => {
    const a = activities.find((x) => x.id === id);
    if (a && a.category === "check_in" && allowedActions(a.status).includes("completeNow") && extras.checkIn.ok) return openCheckIn(a.id);
    setSelected({ id, open: true });
  };
  const onCheckInSaved = () => {
    const a = activities.find((x) => x.id === checkIn.activityId);
    if (a && allowedActions(a.status).includes("completeNow")) void ops.completeNow(a);
  };
  const pendingCheckIn = sorted.find((a) => a.category === "check_in" && allowedActions(a.status).includes("completeNow")) ?? null;

  const { nutrition, sleep, steps, checkIn: checkInData, training } = extras;
  const meals = nutrition.ok ? nutrition.data.meals : [];
  const activeWorkout =
    training.ok && training.data.active
      ? {
          href: sessionHref(training.data.active.kind, training.data.active.id),
          activity: sorted.find((a) => a.trainingSessionId === training.data.active?.id) ?? null,
        }
      : null;
  const flags = {
    ...quickLogFlags({ date, today, hasNext: nextForQuick !== null, sleepLogged: sleep.ok && sleep.data.night !== null }),
  };
  // A piece that failed to load has no sheet to open: leave its button out rather than show a dead one.
  if (!sleep.ok) flags.sleep = false;
  if (!steps.ok) flags.steps = false;
  if (!checkInData.ok) flags.checkIn = false;
  const selectedActivity = activities.find((a) => a.id === selected.id) ?? null;
  const openShift = () => setShift((s) => ({ open: true, key: s.key + 1 }));
  const openCatchUp = () => setCatchUp({ open: true, items: overdue });
  const updateTimeline = () => setEditor({ open: true, plannedOnly: false });

  const toolbar = (
    <>
      <AddActivitySheet open={editor.open} onOpenChange={(open) => setEditor((value) => ({ ...value, open }))}
        plannedOnly={editor.plannedOnly} date={date} today={today} tz={tz} nowMinute={nowMinute}
        activities={sorted} logWater={water.log} ops={ops} />
    </>
  );

  if (activities.length === 0 && !onVacation && !workout && !gym.length && history.length === 0 && water.logs.length === 0) {
    return (
      <>
        <OfflineBanner />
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
          secondaryAction={{ label: "Update timeline", onAction: updateTimeline }}
          className="mt-8"
        />
        {toolbar}
      </>
    );
  }

  return (
    <div>
      <OfflineBanner />
      <InstallPrompt variant="card" />
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-10">
        <div className="space-y-8 lg:col-start-1">
          {vacation ? (
            <VacationCard vacation={vacation} today={today} />
          ) : (
            <NowCard
              current={summary.current}
              next={summary.current ? null : focus}
              nextIsLate={!summary.current && !nextUp && focus !== null}
              following={following}
              summary={summary}
              isToday={isToday}
              tz={tz}
              ops={ops}
              onOpen={open}
              date={date}
              activeWorkout={activeWorkout}
              runGuardMessage={training.ok ? training.data.runGuardMessage : null}
              onCheckIn={(a) => openCheckIn(a.id)}
            />
          )}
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
          <QuickLog
            date={date}
            next={nextForQuick}
            flags={flags}
            ops={ops}
            water={water}
            meal={mealTypeForMinute(nowMinute)}
            checkInDone={checkInData.ok && checkInData.data !== null}
            onAdd={() => setEditor({ open: true, plannedOnly: true })}
            onCheckIn={() => openCheckIn(pendingCheckIn?.id ?? null)}
            onSleep={() => setSleepOpen(true)}
            onSteps={() => setStepsOpen(true)}
            onPain={() => setPainOpen(true)}
          />
        </div>

        <aside className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <TodayNumbers
            date={date}
            today={today}
            weekStart={weekStart}
            weekPct={weekPct}
            summary={summary}
            countable={countable}
            extras={extras}
            waterMl={nutrition.ok ? water.totalMl : null}
            onVacation={onVacation}
            onSleep={() => setSleepOpen(true)}
            onSteps={() => setStepsOpen(true)}
            onCheckIn={() => openCheckIn(pendingCheckIn?.id ?? null)}
            onSelectDate={onSelectDate}
          />
        </aside>

        {(activities.length > 0 || !onVacation || history.length > 0 || water.logs.length > 0) && (
          <section aria-label="Timeline" className="lg:col-start-1">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
              <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Timeline</h2>
              <div className="flex items-center gap-1">
                {isToday && summary.pending > 0 && (
                  <Button variant="ghost" className="min-h-11" onClick={openShift}>Adjust</Button>
                )}
                <Button variant="outline" className="min-h-11" onClick={updateTimeline}>Update timeline</Button>
              </div>
            </div>
            <GymPreview plans={gym} today={isToday} />
            <Timeline activities={activities} date={date} today={today} tz={tz} now={now} ops={ops} onOpen={open}
              meals={meals} waterLogs={water.logs} workout={workout} routine={routine} history={history} />
            <div className="mt-2 flex flex-wrap gap-x-4 text-sm font-medium text-primary">
              <Link className="inline-flex min-h-11 items-center hover:underline" href={`/tempo?date=${date}`}>Update with Tempo</Link>
              <Link className="inline-flex min-h-11 items-center hover:underline" href={`/train/coach?date=${date}#log`}>Log workout</Link>
            </div>
          </section>
        )}
      </div>

      <ActivitySheet
        activity={selectedActivity}
        open={selected.open}
        onOpenChange={(o) => setSelected((s) => ({ ...s, open: o }))}
        date={date}
        tz={tz}
        now={now}
        ops={ops}
        onCheckIn={(a) => openCheckIn(a.id)}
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
      {checkInData.ok && (
        <CheckInSheet
          open={checkIn.open}
          onOpenChange={(o) => setCheckIn((c) => ({ ...c, open: o }))}
          localDate={date}
          initial={checkInData.data}
          onSaved={onCheckInSaved}
          onQueued={onCheckInSaved}
        />
      )}
      {sleep.ok && (
        <SleepSheet
          open={sleepOpen}
          onOpenChange={setSleepOpen}
          initial={sleep.data.night}
          wakeDate={date}
          today={today}
          defaults={{ bedMinute: sleep.data.targets.bedMinute, wakeMinute: sleep.data.targets.wakeMinute }}
          knownNights={sleep.data.night ? { [date]: sleep.data.night } : undefined}
        />
      )}
      {steps.ok && (
        <StepsSheet
          open={stepsOpen}
          onOpenChange={setStepsOpen}
          date={date}
          today={today}
          target={steps.data.target}
          knownDays={steps.data.day && steps.data.day.steps !== null ? { [date]: steps.data.day } : undefined}
        />
      )}
      <PainLogSheet open={painOpen} onOpenChange={setPainOpen} />
      {toolbar}
    </div>
  );
}
