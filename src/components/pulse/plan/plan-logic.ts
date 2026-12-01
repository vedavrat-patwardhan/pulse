import type { CalendarEvent } from "@/components/week-calendar";
import { CATEGORY_LABEL, CATEGORY_TONE, isBackgroundCategory, type Category } from "@/components/pulse/category-meta";
import { addDays, isLocalDate, weekdayOf } from "@/lib/local-date";
import { formatMinute, instantToLocalMinute, plannedToInstant, todayIn } from "@/lib/time";
import type { Recurrence } from "@/modules/routine/domain/recurrence";

// Pure helpers behind the Plan screens: week maths, WeekDay -> calendar events, minute <-> clock conversions.

export type WeekStart = 0 | 1;

/** UserSettings.weekStartsOn is an Int; the calendar supports Sunday (0) and Monday (1). */
export function normalizeWeekStart(value: number | null | undefined): WeekStart {
  return value === 0 ? 0 : 1;
}

/** First day of the week that contains `localDate`. */
export function weekStartOf(localDate: string, weekStartsOn: WeekStart): string {
  const offset = (weekdayOf(localDate) - weekStartsOn + 7) % 7;
  return addDays(localDate, -offset);
}

/** The `?week=` param when it is a real date, else today, snapped to the start of its week. */
export function resolveWeekStart(param: string | undefined, today: string, weekStartsOn: WeekStart): string {
  return weekStartOf(param && isLocalDate(param) ? param : today, weekStartsOn);
}

/** A browser-local Date (the calendar's days) -> "YYYY-MM-DD". */
export function dateToLocalDate(d: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" -> local midnight Date, for the calendar's `date` prop. */
export function localDateToDate(localDate: string): Date {
  const [y, m, d] = localDate.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
/** Weekday numbers (Sunday = 0) in the order we show them: Monday first. */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;
export const weekdayShort = (day: number) => DAY_SHORT[day] ?? "";

/** "Mon 30 Nov" */
export function formatDayLabel(localDate: string): string {
  const [, m, d] = localDate.split("-").map(Number);
  return `${DAY_SHORT[weekdayOf(localDate)]} ${d} ${MONTH_SHORT[m - 1]}`;
}

/** "30 Nov" */
export function formatShortDate(localDate: string): string {
  const [, m, d] = localDate.split("-").map(Number);
  return `${d} ${MONTH_SHORT[m - 1]}`;
}

/** "30 Nov – 6 Dec" */
export function formatWeekRange(weekStart: string): string {
  return `${formatShortDate(weekStart)} – ${formatShortDate(addDays(weekStart, 6))}`;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];

/** "Every day", "Weekdays", "Mon · Wed · Fri", "12 Dec · 19 Dec", "5 specific dates". */
export function recurrenceSummary(rec: Recurrence | null): string {
  if (!rec) return "No schedule";
  if (rec.type === "daily") return "Every day";
  if (rec.type === "weekly") {
    const days = [...new Set(rec.days)];
    const has = (set: number[]) => days.length === set.length && set.every((d) => days.includes(d));
    if (days.length === 7) return "Every day";
    if (has(WEEKDAYS)) return "Weekdays";
    if (has(WEEKEND)) return "Weekends";
    return WEEKDAY_ORDER.filter((d) => days.includes(d)).map(weekdayShort).join(" · ");
  }
  const dates = [...rec.dates].sort();
  if (dates.length <= 3) return dates.map(formatShortDate).join(" · ");
  return `${dates.length} specific dates`;
}

// ── Week view data ───────────────────────────────────────

/** The slice of a WeekActivity the calendar needs (structurally a WeekActivity). */
export type PlanActivityView = {
  id: string;
  title: string;
  category: string;
  plannedStartMinute: number;
  plannedEndMinute: number;
  isFixed: boolean;
  status: string;
  version: number | null;
  preview: boolean;
};

export type PlanDayView = {
  localDate: string;
  /** False until a DailyPlan exists; the activities are then template previews. */
  planned: boolean;
  templateId: string | null;
  templateName: string | null;
  activities: PlanActivityView[];
  /** Inside a vacation: shown with a band label instead of a routine. */
  onVacation?: boolean;
};

/** Structural view of a WeekDay, so this file needs no server imports. */
export function toPlanDayView(day: {
  localDate: string;
  plan: { sourceTemplateId: string | null } | null;
  resolvedTemplateName: string | null;
  activities: PlanActivityView[];
  onVacation?: boolean;
}): PlanDayView {
  return {
    localDate: day.localDate,
    planned: day.plan !== null,
    templateId: day.plan?.sourceTemplateId ?? null,
    templateName: day.resolvedTemplateName,
    onVacation: day.onVacation === true,
    activities: day.activities.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      plannedStartMinute: a.plannedStartMinute,
      plannedEndMinute: a.plannedEndMinute,
      isFixed: a.isFixed,
      status: a.status,
      version: a.version,
      preview: a.preview,
    })),
  };
}

export type EventMeta = { date: string; version: number | null; movable: boolean };

/** Only stored, upcoming/paused, non-fixed, non-work activities can be rescheduled from the calendar. */
export function isMovable(a: Pick<PlanActivityView, "status" | "isFixed" | "category" | "preview" | "version">): boolean {
  return (
    !a.preview &&
    a.version !== null &&
    !a.isFixed &&
    !isBackgroundCategory(a.category as Category) &&
    (a.status === "upcoming" || a.status === "paused")
  );
}

function eventTitle(a: PlanActivityView): string {
  if (a.status === "completed") return `✓ ${a.title}`;
  if (a.status === "skipped") return `${a.title} (skipped)`;
  return a.title;
}

export function activityToEvent(localDate: string, a: PlanActivityView, tz: string): CalendarEvent {
  const category = (a.category in CATEGORY_TONE ? a.category : "custom") as Category;
  return {
    id: a.id,
    title: eventTitle(a),
    start: plannedToInstant(localDate, a.plannedStartMinute, tz),
    end: plannedToInstant(localDate, a.plannedEndMinute, tz),
    tone: CATEGORY_TONE[category],
    // Shown but not draggable: fixed items, work blocks, started/finished ones and previews.
    busy: !isMovable(a),
    ...(isBackgroundCategory(category) ? { background: true } : {}),
  };
}

export function buildWeekEvents(days: PlanDayView[], tz: string): { events: CalendarEvent[]; meta: Map<string, EventMeta> } {
  const events: CalendarEvent[] = [];
  const meta = new Map<string, EventMeta>();
  for (const day of days) {
    for (const a of day.activities) {
      events.push(activityToEvent(day.localDate, a, tz));
      meta.set(a.id, { date: day.localDate, version: a.version, movable: isMovable(a) });
    }
  }
  return { events, meta };
}

/** Where a dragged/created calendar event sits in the user's timezone. */
export function eventTimes(ev: { start: Date; end: Date }, tz: string): { date: string; startMinute: number; endMinute: number } {
  const start = new Date(ev.start);
  const end = new Date(ev.end);
  const date = todayIn(tz, start);
  return { date, startMinute: instantToLocalMinute(start, date, tz), endMinute: instantToLocalMinute(end, date, tz) };
}

// ── Template editor ──────────────────────────────────────

export const MIN_DURATION = 5;
export const DURATION_STEP = 5;
/** The schema lets an activity run until the end of the next day. */
export const MAX_END_MINUTE = 2879;
const LAST_START = 1439;

/** "HH:MM" for a time-picker (wraps past midnight). */
export const minuteToTime = (minute: number) => formatMinute(minute);

export function timeToMinute(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return null;
  const minute = Number(m[1]) * 60 + Number(m[2]);
  return minute < 1440 ? minute : null;
}

/** Keeps a start/duration pair inside what the schema accepts; `clamped` says the duration had to shrink. */
export function clampItemTiming(startMinute: number, durationMin: number): { startMinute: number; durationMin: number; clamped: boolean } {
  const start = Math.min(LAST_START, Math.max(0, Math.round(startMinute)));
  const wanted = Math.max(MIN_DURATION, Math.round(durationMin));
  const room = Math.max(MIN_DURATION, MAX_END_MINUTE - start);
  return { startMinute: start, durationMin: Math.min(wanted, room), clamped: wanted > room };
}

/** "Ends 07:30", or "Ends 06:00 tomorrow" when it runs past midnight. */
export function describeEnd(startMinute: number, durationMin: number): string {
  const end = startMinute + durationMin;
  return end >= 1440 ? `Ends ${formatMinute(end)} the next day` : `Ends ${formatMinute(end)}`;
}

/** Where a new item can go: right after the last one, else 09:00. */
export function suggestNextStart(items: { startMinute: number; durationMin: number }[]): number {
  if (items.length === 0) return 9 * 60;
  const end = Math.max(...items.map((i) => i.startMinute + i.durationMin));
  return Math.min(LAST_START - 30, Math.ceil(end / 5) * 5);
}

export function sortByStart<T extends { startMinute: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.startMinute - b.startMinute);
}

export function isChronological(items: readonly { startMinute: number }[]): boolean {
  return items.every((item, i) => i === 0 || items[i - 1].startMinute <= item.startMinute);
}

export const CATEGORY_OPTIONS = (Object.keys(CATEGORY_LABEL) as Category[]).map((value) => ({
  value,
  label: CATEGORY_LABEL[value],
}));
