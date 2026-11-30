import { weekdayOf } from "@/lib/local-date";
import { instantToLocalMinute, todayIn } from "@/lib/time";
import type { DueReminder, PlannedForDue, QuietHours, RuleForDue, Schedule } from "./types";

export const WINDOW_MS = 5 * 60_000;
/** At most one interval-type notification per user per this long. */
export const INTERVAL_GAP_MS = 45 * 60_000;
const WINDOW_MIN = WINDOW_MS / 60_000;

/** Quiet hours may cross midnight (22:00 to 06:30). Start is inclusive, end exclusive. */
export function isInQuietHours(minute: number, quiet: QuietHours | null | undefined): boolean {
  if (!quiet || !quiet.enabled || quiet.startMinute === quiet.endMinute) return false;
  const m = ((minute % 1440) + 1440) % 1440;
  return quiet.startMinute < quiet.endMinute
    ? m >= quiet.startMinute && m < quiet.endMinute
    : m >= quiet.startMinute || m < quiet.endMinute;
}

type Slot = { minute: number; activityTitle: string | null; offsetMin: number | null };

function inWindow(minute: number, windowMinute: number): boolean {
  return minute >= windowMinute && minute < windowMinute + WINDOW_MIN;
}

function weekdayOk(schedule: Schedule, weekday: number): boolean {
  if (schedule.type === "activity") return true;
  return !schedule.weekdays || schedule.weekdays.length === 0 || schedule.weekdays.includes(weekday);
}

/** The first slot of this schedule inside the window, if any. */
function slotInWindow(
  schedule: Schedule,
  windowMinute: number,
  weekday: number,
  activities: readonly PlannedForDue[],
): Slot | null {
  if (!weekdayOk(schedule, weekday)) return null;
  if (schedule.type === "fixed") {
    return inWindow(schedule.minute, windowMinute)
      ? { minute: schedule.minute, activityTitle: null, offsetMin: null }
      : null;
  }
  if (schedule.type === "interval") {
    for (let m = windowMinute; m < windowMinute + WINDOW_MIN; m++) {
      if (m >= schedule.fromMinute && m <= schedule.toMinute && (m - schedule.fromMinute) % schedule.everyMin === 0) {
        return { minute: m, activityTitle: null, offsetMin: null };
      }
    }
    return null;
  }
  const categories: readonly string[] = Array.isArray(schedule.category) ? schedule.category : [schedule.category];
  for (const a of activities) {
    if (!categories.includes(a.category)) continue;
    const m = a.plannedStartMinute + schedule.offsetMin;
    if (inWindow(m, windowMinute)) return { minute: m, activityTitle: a.title, offsetMin: schedule.offsetMin };
  }
  return null;
}

export type DueInput = {
  rules: readonly RuleForDue[];
  nowUtc: Date;
  tz: string;
  quietHours: QuietHours | null;
  /** Today's (local) planned activities that are still upcoming. */
  todaysActivities: readonly PlannedForDue[];
  /** When this user last got an interval-type notification (any interval rule's lastSentAt). */
  lastSentAt: Date | null;
};

/**
 * Reminders due in the 5-minute window containing `nowUtc`. Excludes disabled/snoozed rules,
 * quiet hours, weekday mismatches and slots already sent (rule.lastSentAt is inside this
 * window or later). Interval reminders are dropped while the user's last interval-type
 * notification is under 45 minutes old.
 */
export function dueReminders(input: DueInput): DueReminder[] {
  const { rules, nowUtc, tz, quietHours, todaysActivities, lastSentAt } = input;
  const windowStart = new Date(Math.floor(nowUtc.getTime() / WINDOW_MS) * WINDOW_MS);
  const date = todayIn(tz, windowStart);
  const windowMinute = instantToLocalMinute(windowStart, date, tz);
  const weekday = weekdayOf(date);
  const intervalBlocked = lastSentAt !== null && nowUtc.getTime() - lastSentAt.getTime() < INTERVAL_GAP_MS;

  const due: DueReminder[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.snoozedUntil && rule.snoozedUntil.getTime() > nowUtc.getTime()) continue;
    if (rule.lastSentAt && rule.lastSentAt.getTime() >= windowStart.getTime()) continue;
    if (rule.schedule.type === "interval" && intervalBlocked) continue;
    const slot = slotInWindow(rule.schedule, windowMinute, weekday, todaysActivities);
    if (!slot) continue;
    if (rule.respectQuietHours && isInQuietHours(slot.minute, quietHours)) continue;
    due.push({
      ruleId: rule.id,
      kind: rule.kind,
      scheduleType: rule.schedule.type,
      slotMinute: slot.minute,
      activityTitle: slot.activityTitle,
      offsetMin: slot.offsetMin,
    });
  }
  return due;
}
