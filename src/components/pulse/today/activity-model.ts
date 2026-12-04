import type { getDay } from "@/modules/day";
import { plannedCompletionWindow, recordedCompletion, type ActivityStatus } from "@/modules/day/domain/status";
import { addDays, weekdayOf } from "@/lib/local-date";
import { instantToLocalMinute } from "@/lib/time";
import { isBackgroundCategory, type Category } from "../category-meta";

// Pure view-model helpers for the Today screen. No React, no server imports (types only).

export type DayData = Awaited<ReturnType<typeof getDay>>;
export type ActivityView = DayData["activities"][number];

export const STATUS_LABEL: Record<ActivityStatus, string> = {
  upcoming: "Upcoming",
  in_progress: "In progress",
  paused: "Paused",
  completed: "Completed",
  skipped: "Skipped",
};

export const isFinished = (a: Pick<ActivityView, "status">) => a.status === "completed" || a.status === "skipped";
export const isBackground = (a: Pick<ActivityView, "category">) => isBackgroundCategory(a.category as Category);

export function sortActivities<T extends Pick<ActivityView, "plannedStartMinute" | "plannedEndMinute" | "sortOrder" | "id">>(
  list: readonly T[],
): T[] {
  return [...list].sort(
    (a, b) =>
      a.plannedStartMinute - b.plannedStartMinute ||
      a.plannedEndMinute - b.plannedEndMinute ||
      a.sortOrder - b.sortOrder ||
      a.id.localeCompare(b.id),
  );
}

type ElapsedInput = Pick<ActivityView, "status" | "actualStartAt" | "actualEndAt" | "pausedMs" | "updatedAt">;

/**
 * Milliseconds of active time. In progress: wall clock since the start minus paused time.
 * Paused: frozen at the last update (the pause itself is the last write to the row).
 * Completed: start to end minus paused time. null when there is no start.
 */
export function elapsedMs(a: ElapsedInput, nowMs: number): number | null {
  if (!a.actualStartAt) return null;
  const start = a.actualStartAt.getTime();
  let end: number;
  if (a.status === "in_progress") end = nowMs;
  else if (a.status === "paused") end = Math.min(nowMs, a.updatedAt.getTime());
  else if (a.actualEndAt) end = a.actualEndAt.getTime();
  else return null;
  return Math.max(0, end - start - a.pausedMs);
}

/** "0:34:10" */
export function formatElapsed(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** "34 min", "1 h 05 min", "2 h". */
export function durationLabel(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} h` : `${h} h ${String(r).padStart(2, "0")} min`;
}

/** "HH:MM" -> minutes since midnight; null when malformed. */
export function timeToMinute(time: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** Clock time of an instant in `tz`, 24-hour: "06:12". */
export function formatClock(instant: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(instant);
}

/** Minutes the actual start differs from the planned start; null without a start. */
export function deltaMinutes(
  a: Pick<ActivityView, "actualStartAt" | "plannedStartMinute">,
  date: string,
  tz: string,
): number | null {
  if (!a.actualStartAt) return null;
  return instantToLocalMinute(a.actualStartAt, date, tz) - a.plannedStartMinute;
}

/** "+8m" / "−3m" / "on time". */
export function deltaLabel(delta: number): string {
  if (delta === 0) return "on time";
  return `${delta > 0 ? "+" : "−"}${Math.abs(delta)}m`;
}

// --- Optimistic transitions (mirror the server's patches; the refreshed props replace them) ---

export type OptimisticAction =
  | { kind: "start" }
  | { kind: "pause" }
  | { kind: "resume" }
  | { kind: "complete" }
  | { kind: "completeNow"; durationMin?: number }
  | { kind: "completeAsPlanned"; date: string; tz: string }
  | { kind: "skip" }
  | { kind: "reopen" }
  | { kind: "reschedule"; startMinute: number; endMinute: number }
  | { kind: "update"; patch: Partial<Pick<ActivityView, "title" | "notes" | "category">> };

export type OptimisticEvent = { id: string; action: OptimisticAction } | { id: string; action: { kind: "remove" } };

const CLEARED = { actualStartAt: null, actualEndAt: null, pausedMs: 0, actualDurationMin: null, durationOverridden: false } as const;

export function applyOptimistic(a: ActivityView, action: OptimisticAction, now: Date): ActivityView {
  const next = { ...a, version: a.version + 1, updatedAt: now };
  switch (action.kind) {
    case "start":
      return { ...next, status: "in_progress", actualStartAt: now, actualEndAt: null, pausedMs: 0 };
    case "pause":
      return { ...next, status: "paused" };
    case "resume": {
      const added = a.status === "paused" ? Math.max(0, now.getTime() - a.updatedAt.getTime()) : 0;
      return { ...next, status: "in_progress", pausedMs: a.pausedMs + added };
    }
    case "complete": {
      const start = a.actualStartAt ?? now;
      const added = a.status === "paused" ? Math.max(0, now.getTime() - a.updatedAt.getTime()) : 0;
      const pausedMs = a.pausedMs + added;
      const ms = Math.max(0, now.getTime() - start.getTime() - pausedMs);
      return {
        ...next,
        status: "completed",
        actualStartAt: start,
        actualEndAt: now,
        pausedMs,
        actualDurationMin: a.durationOverridden ? a.actualDurationMin : Math.round(ms / 60_000),
      };
    }
    case "completeNow": {
      const planned = Math.max(1, a.plannedEndMinute - a.plannedStartMinute);
      const dur = action.durationMin ?? planned;
      return {
        ...next,
        status: "completed",
        actualStartAt: new Date(now.getTime() - dur * 60_000),
        actualEndAt: now,
        pausedMs: 0,
        actualDurationMin: dur,
        durationOverridden: false,
      };
    }
    case "completeAsPlanned": {
      const times = plannedCompletionWindow(a, action.date, action.tz, now);
      return times ? { ...next, ...recordedCompletion(times.start, times.end, now, "planned").patch } : a;
    }
    case "skip":
      return { ...next, status: "skipped", ...CLEARED };
    case "reopen":
      return { ...next, status: "upcoming", ...CLEARED };
    case "reschedule":
      return {
        ...next,
        plannedStartMinute: action.startMinute,
        plannedEndMinute: action.endMinute,
        rescheduledCount: a.rescheduledCount + 1,
      };
    case "update":
      return { ...next, ...action.patch };
  }
}

export function reduceOptimistic(list: ActivityView[], event: OptimisticEvent, now = new Date()): ActivityView[] {
  if (event.action.kind === "remove") return list.filter((a) => a.id !== event.id);
  const action = event.action;
  return list.map((a) => (a.id === event.id ? applyOptimistic(a, action, now) : a));
}

/**
 * Collapses finished rows that sit before the first pending one, keeping the last `keep` visible.
 * Background bands (work) never count as pending and are never hidden.
 */
export function collapseFinished<T extends Pick<ActivityView, "id" | "status" | "category">>(
  sorted: readonly T[],
  keep = 3,
): { visible: T[]; hidden: T[] } {
  const firstPending = sorted.findIndex((a) => !isBackground(a) && !isFinished(a));
  const lead = (firstPending === -1 ? sorted : sorted.slice(0, firstPending)).filter((a) => !isBackground(a) && isFinished(a));
  const hidden = lead.length > keep ? lead.slice(0, lead.length - keep) : [];
  const hiddenIds = new Set(hidden.map((a) => a.id));
  return { hidden, visible: sorted.filter((a) => !hiddenIds.has(a.id)) };
}

/** Monday on or before `date`. */
export function weekStartOf(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** "Monday 30 November" for a local date (timezone-independent). */
export function longDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(",", "");
}
