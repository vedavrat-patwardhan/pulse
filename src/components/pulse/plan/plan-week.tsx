"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addActivityAction,
  createDayPlanAction,
  deleteActivityAction,
  rescheduleActivityAction,
  updateActivityAction,
} from "@/app/(app)/plan/actions";
import { Button } from "@/components/button";
import { SegmentedControl } from "@/components/segmented-control";
import { toast } from "@/components/toast-stack";
import { WeekCalendar, type CalendarEvent } from "@/components/week-calendar";
import { CATEGORY_TONE, type Category } from "@/components/pulse/category-meta";
import { addDays } from "@/lib/local-date";
import { ActivityCategorySheet, type CategorySheetTarget } from "./activity-category-sheet";
import { ChangeTemplateDialog, type TemplateOption } from "./change-template-dialog";
import {
  buildWeekEvents,
  dateToLocalDate,
  eventTimes,
  formatDayLabel,
  localDateToDate,
  weekStartOf,
  type PlanDayView,
  type WeekStart,
} from "./plan-logic";

type Failure = { error: string; code?: string };

type Props = {
  tz: string;
  today: string;
  weekStart: string;
  weekStartsOn: WeekStart;
  days: PlanDayView[];
  templates: TemplateOption[];
};

function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = React.useState(0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

export function PlanWeek({ tz, today, weekStart, weekStartsOn, days, templates }: Props) {
  const router = useRouter();
  const [navigating, startNavigation] = React.useTransition();
  const [mode, setMode] = React.useState<"day" | "week">("week");
  const [anchor, setAnchor] = React.useState(() => (days.some((d) => d.localDate === today) ? today : weekStart));
  const [shownWeek, setShownWeek] = React.useState(weekStart);
  const [changing, setChanging] = React.useState<string | null>(null);
  const [sheet, setSheet] = React.useState<CategorySheetTarget | null>(null);
  const [creating, setCreating] = React.useState<string | null>(null);

  // The server is the source of truth: when a new week (or fresh data) arrives, start from it.
  const built = React.useMemo(() => buildWeekEvents(days, tz), [days, tz]);
  const [source, setSource] = React.useState(built);
  const [events, setEvents] = React.useState<CalendarEvent[]>(built.events);
  if (source !== built) {
    setSource(built);
    setEvents(built.events);
  }
  if (shownWeek !== weekStart) {
    setShownWeek(weekStart);
    if (weekStartOf(anchor, weekStartsOn) !== weekStart) setAnchor(days.some((d) => d.localDate === today) ? today : weekStart);
  }

  const metaRef = React.useRef(built.meta);
  React.useEffect(() => {
    metaRef.current = built.meta;
  }, [built]);

  const wrapRef = React.useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);
  const span = mode === "day" ? 1 : width === 0 || width >= 560 ? 7 : width >= 300 ? 3 : 1;
  const first = span === 7 ? weekStartOf(anchor, weekStartsOn) : anchor;
  const visible = Array.from({ length: span }, (_, i) => addDays(first, i));
  const byDate = new Map(days.map((d) => [d.localDate, d]));
  const visibleUnplanned = visible.map((d) => byDate.get(d)).filter((d): d is PlanDayView => !!d && !d.planned && d.activities.length > 0);

  const fail = (res: Failure) => {
    toast.error(res.error);
    if (res.code === "conflict") router.refresh();
    return new Error(res.error);
  };

  const onDateChange = (firstDay: Date) => {
    const next = dateToLocalDate(firstDay);
    setAnchor(next);
    const nextWeek = weekStartOf(next, weekStartsOn);
    if (nextWeek !== weekStart) startNavigation(() => router.push(`/plan?week=${nextWeek}`, { scroll: false }));
  };

  const onUpdate = async (ev: CalendarEvent) => {
    const meta = metaRef.current.get(ev.id);
    if (!meta || !meta.movable || meta.version === null) throw new Error("This activity can't be moved here.");
    const t = eventTimes(ev, tz);
    if (t.date !== meta.date) {
      toast.error("Moves stay within one day", { description: "Drag it to another time on the same day, or change the day's routine instead." });
      throw new Error("cross-day");
    }
    const res = await rescheduleActivityAction({ id: ev.id, baseVersion: meta.version, startMinute: t.startMinute, endMinute: t.endMinute, reason: "manual" });
    if (!res.ok) throw fail(res);
    metaRef.current.set(ev.id, { ...meta, version: res.data.version });
  };

  const onCreate = async (ev: CalendarEvent): Promise<CalendarEvent> => {
    const t = eventTimes(ev, tz);
    const wasUnplanned = byDate.get(t.date)?.planned === false;
    const res = await addActivityAction({ localDate: t.date, title: ev.title, category: "custom", startMinute: t.startMinute, endMinute: t.endMinute });
    if (!res.ok) throw fail(res);
    metaRef.current.set(res.data.id, { date: t.date, version: res.data.version, movable: true });
    setSheet({ id: res.data.id, title: res.data.title, category: "custom" });
    if (wasUnplanned) toast.info(`Created the plan for ${formatDayLabel(t.date)}`, { description: "Its routine's activities are now part of the day." });
    return { ...ev, id: res.data.id, tone: CATEGORY_TONE.custom };
  };

  const onDelete = async (ev: CalendarEvent) => {
    const meta = metaRef.current.get(ev.id);
    if (!meta || meta.version === null) throw new Error("This activity can't be deleted here.");
    const res = await deleteActivityAction({ id: ev.id, baseVersion: meta.version });
    if (!res.ok) throw fail(res);
    metaRef.current.delete(ev.id);
  };

  const changeCategory = async (id: string, category: Category): Promise<string | null> => {
    const meta = metaRef.current.get(id);
    if (!meta || meta.version === null) return "This activity isn't saved yet.";
    const res = await updateActivityAction({ id, baseVersion: meta.version, patch: { category } });
    if (!res.ok) {
      if (res.code === "conflict") router.refresh();
      return res.error;
    }
    metaRef.current.set(id, { ...meta, version: res.data.version });
    setEvents((all) => all.map((e) => (e.id === id ? { ...e, tone: CATEGORY_TONE[category] } : e)));
    return null;
  };

  const createPlan = async (date: string) => {
    setCreating(date);
    const res = await createDayPlanAction(date);
    setCreating(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`Plan created for ${formatDayLabel(date)}`, {
      description: res.data.templateName ? `Built from ${res.data.templateName}. You can now move things around.` : "It's empty. Drag on the calendar to add activities.",
    });
    router.refresh();
  };

  const changingDay = changing ? (byDate.get(changing) ?? null) : null;

  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Calendar range"
          size="sm"
          value={mode}
          onValueChange={(v) => setMode(v === "day" ? "day" : "week")}
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
          ]}
        />
        <Link
          href={anchor === today ? "/today" : `/today?date=${anchor}`}
          className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary hover:bg-accent"
        >
          View {formatDayLabel(anchor)} timeline
        </Link>
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div ref={wrapRef} className={navigating ? "opacity-70 transition-opacity" : "transition-opacity"} aria-busy={navigating}>
          {/* Routine chip for each visible day, lined up with the calendar's columns. */}
          <div className="mb-2 grid" style={{ marginLeft: 45, gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}>
            {visible.map((date) => {
              const day = byDate.get(date);
              return (
                <div key={date} className="flex min-w-0 justify-center px-0.5">
                  {day?.onVacation && (
                    <span className="max-w-full truncate rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">On vacation</span>
                  )}
                  {day && !day.onVacation && (
                    <button
                      type="button"
                      onClick={() => setChanging(date)}
                      aria-label={`${formatDayLabel(date)}: ${day.templateName ?? "no routine"}. Change routine for this day`}
                      className="max-w-full cursor-pointer truncate rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {day.templateName ?? "No routine"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <WeekCalendar
            label="Week calendar"
            events={events}
            onEventsChange={setEvents}
            onUpdate={onUpdate}
            onCreate={onCreate}
            onDelete={onDelete}
            date={localDateToDate(anchor)}
            onDateChange={onDateChange}
            days={mode === "day" ? 1 : "auto"}
            weekStartsOn={weekStartsOn}
            startHour={4}
            endHour={23}
            step={5}
            height={560}
          />

          <p className="mt-3 text-xs text-muted-foreground">
            Hatched blocks can&apos;t be dragged here: fixed items, work, activities already started or finished, and days that don&apos;t have a plan yet.
          </p>

          {visibleUnplanned.length > 0 && (
            <div role="note" className="mt-3 rounded-[14px] border border-border bg-card p-3">
              <p className="text-sm text-foreground">
                {visibleUnplanned.length === 1 ? `${formatDayLabel(visibleUnplanned[0].localDate)} has no plan yet.` : "Some days have no plan yet."}{" "}
                <span className="text-muted-foreground">What you see is its routine as a preview. Create the plan to move things around.</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {visibleUnplanned.map((d) => (
                  <Button key={d.localDate} size="sm" variant="outline" loading={creating === d.localDate} statusLabels={{ pending: "Creating" }} onClick={() => createPlan(d.localDate)}>
                    {`Create ${formatDayLabel(d.localDate)}'s plan`}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside aria-label="Routine for each day this week">
          <h2 className="text-sm font-medium text-foreground">Routine for each day</h2>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {days.map((d) => (
              <li key={d.localDate} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-foreground">
                    {formatDayLabel(d.localDate)}
                    {d.localDate === today && <span className="ml-2 text-xs font-medium text-primary">Today</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {d.onVacation ? "On vacation" : (d.templateName ?? "No routine")}
                    {d.activities.length > 0 && ` · ${d.activities.length} ${d.activities.length === 1 ? "activity" : "activities"}`}
                    {!d.planned && d.activities.length > 0 && " · preview"}
                  </p>
                </div>
                {!d.onVacation && (
                  <Button size="xs" variant="ghost" onClick={() => setChanging(d.localDate)} aria-label={`Change routine for ${formatDayLabel(d.localDate)}`}>
                    Change
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <ChangeTemplateDialog day={changingDay} templates={templates} onClose={() => setChanging(null)} />
      <ActivityCategorySheet target={sheet} onClose={() => setSheet(null)} onChange={changeCategory} />
    </div>
  );
}
