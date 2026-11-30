import type { ReminderKind, Schedule } from "./types";

export type DefaultRule = {
  kind: ReminderKind;
  enabled: boolean;
  schedule: Schedule;
  respectQuietHours: boolean;
};

export type DefaultsSettings = { wakeMinute: number | null; bedMinute: number | null };

const WEEKDAYS = [1, 2, 3, 4, 5];
const WORK_FROM = 10 * 60;
const WORK_TO = 17 * 60 + 30;

/**
 * The rules PULSE starts a user with. Every kind is created (so each has a switch in the
 * UI); it is on only when the user picked it at onboarding. Wake and sleep need the user's
 * own wake/bed times and are skipped when those are unknown. Eye rest shares the movement
 * slots on purpose: the 45-minute interval-notification limit would otherwise swallow it,
 * and aligned slots coalesce into one notification.
 */
export function defaultRulesFromPrefs(prefs: unknown, settings: DefaultsSettings): DefaultRule[] {
  const p: Record<string, unknown> = prefs && typeof prefs === "object" && !Array.isArray(prefs) ? (prefs as Record<string, unknown>) : {};
  const on = (key: string) => p[key] === true;
  const rules: DefaultRule[] = [];

  if (settings.wakeMinute !== null) {
    // The user's own wake time: let it through even inside quiet hours.
    rules.push({ kind: "wake", enabled: on("wake"), schedule: { type: "fixed", minute: settings.wakeMinute }, respectQuietHours: false });
  }
  rules.push({
    kind: "workout",
    enabled: on("workout"),
    schedule: { type: "activity", category: ["gym", "run", "yoga"], offsetMin: -10 },
    respectQuietHours: true,
  });
  rules.push({
    kind: "meal",
    enabled: on("meals"),
    schedule: { type: "activity", category: "meal", offsetMin: -10 },
    respectQuietHours: true,
  });
  rules.push({
    kind: "water",
    enabled: on("water"),
    schedule: { type: "interval", everyMin: 120, fromMinute: 9 * 60, toMinute: 19 * 60 },
    respectQuietHours: true,
  });
  rules.push({
    kind: "movement",
    enabled: on("movement"),
    schedule: { type: "interval", everyMin: 60, fromMinute: WORK_FROM, toMinute: WORK_TO, weekdays: WEEKDAYS },
    respectQuietHours: true,
  });
  rules.push({
    kind: "eye_rest",
    enabled: on("movement"),
    schedule: { type: "interval", everyMin: 60, fromMinute: WORK_FROM, toMinute: WORK_TO, weekdays: WEEKDAYS },
    respectQuietHours: true,
  });
  if (settings.bedMinute !== null) {
    rules.push({
      kind: "sleep",
      enabled: on("sleep"),
      schedule: { type: "fixed", minute: (((settings.bedMinute - 30) % 1440) + 1440) % 1440 },
      respectQuietHours: true,
    });
  }
  rules.push({ kind: "check_in", enabled: on("checkin"), schedule: { type: "fixed", minute: 21 * 60 + 30 }, respectQuietHours: true });
  return rules;
}
