import { z } from "zod";

/** Mirrors the `ReminderKind` enum in prisma/schema.prisma. */
export const REMINDER_KINDS = [
  "wake",
  "workout",
  "meal",
  "water",
  "walk",
  "mobility",
  "eye_rest",
  "movement",
  "sleep",
  "check_in",
  "assessment",
] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
export const reminderKindSchema = z.enum(REMINDER_KINDS);

/** Mirrors the `RoutineCategory` enum (what a planned activity can be). */
export const ACTIVITY_CATEGORIES = [
  "wake",
  "hydration",
  "breathwork",
  "mobility",
  "gym",
  "run",
  "yoga",
  "meal",
  "work",
  "walk",
  "wind_down",
  "sleep",
  "check_in",
  "custom",
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

const minuteOfDay = z.number().int().min(0).max(1439);
/** 0..6 with Sunday = 0. Missing or empty = every day. */
const weekdays = z.array(z.number().int().min(0).max(6)).max(7).optional();

export const scheduleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("fixed"), minute: minuteOfDay, weekdays }),
  z
    .object({
      type: z.literal("interval"),
      everyMin: z.number().int().min(15).max(720),
      fromMinute: minuteOfDay,
      toMinute: minuteOfDay,
      weekdays,
    })
    .refine((s) => s.toMinute >= s.fromMinute, { message: "The window must end after it starts.", path: ["toMinute"] }),
  z.object({
    type: z.literal("activity"),
    category: z.union([z.enum(ACTIVITY_CATEGORIES), z.array(z.enum(ACTIVITY_CATEGORIES)).min(1).max(6)]),
    /** Minutes relative to the activity's planned start; negative = before. */
    offsetMin: z.number().int().min(-240).max(240),
  }),
]);
export type Schedule = z.infer<typeof scheduleSchema>;

export type QuietHours = { enabled: boolean; startMinute: number; endMinute: number };

/** What the due-calculation needs to know about a rule. */
export type RuleForDue = {
  id: string;
  kind: ReminderKind;
  enabled: boolean;
  schedule: Schedule;
  respectQuietHours: boolean;
  snoozedUntil: Date | null;
  lastSentAt: Date | null;
};

export type PlannedForDue = { category: string; plannedStartMinute: number; title: string };

export type DueReminder = {
  ruleId: string;
  kind: ReminderKind;
  scheduleType: Schedule["type"];
  /** Local minute-of-day the slot falls on. */
  slotMinute: number;
  /** For activity-relative reminders. */
  activityTitle: string | null;
  offsetMin: number | null;
};

export type ReminderNotification = {
  title: string;
  body: string;
  /** One tag per kind so a newer reminder replaces an older one instead of stacking. */
  tag: string;
  url: string;
  kinds: ReminderKind[];
  ruleIds: string[];
};
