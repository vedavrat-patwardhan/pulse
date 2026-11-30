import type { DueReminder, ReminderKind, ReminderNotification } from "./types";

/** Calm, short and actionable. Never guilt, never pressure; water is never a quota. */
function bodyFor(r: Pick<DueReminder, "kind" | "activityTitle" | "offsetMin">): string {
  const { kind, activityTitle: title, offsetMin } = r;
  const lead = offsetMin !== null && offsetMin < 0 ? ` in ${-offsetMin} minutes` : "";
  switch (kind) {
    case "wake":
      return "Good morning. Your day is ready when you are.";
    case "workout":
      return title ? `${title} is coming up${lead}. Move when it feels right.` : "A workout is coming up.";
    case "meal":
      return title ? `${title} is coming up${lead}.` : "A meal is coming up.";
    case "water":
      return "A sip of water if you're thirsty.";
    case "walk":
      return "Time for a 5-minute walk.";
    case "mobility":
      return "A few minutes of gentle mobility could feel good.";
    case "eye_rest":
      return "Look 20 ft away for 20 seconds.";
    case "movement":
      return "Stand up and stretch, or take a short walk.";
    case "sleep":
      return "Wind-down starts soon. Dim the lights when you're ready.";
    case "check_in":
      return "A quick check-in: how are you feeling today?";
    case "assessment":
      return "A short assessment is ready whenever suits you.";
  }
}

const SHORT_LABEL: Record<ReminderKind, string> = {
  wake: "wake-up",
  workout: "workout",
  meal: "meal",
  water: "water",
  walk: "walk",
  mobility: "mobility",
  eye_rest: "eye rest",
  movement: "movement",
  sleep: "wind-down",
  check_in: "check-in",
  assessment: "assessment",
};

/** Most time-specific first, then the workday nudges. */
const PRIORITY: ReminderKind[] = [
  "workout",
  "meal",
  "wake",
  "sleep",
  "check_in",
  "assessment",
  "movement",
  "walk",
  "mobility",
  "eye_rest",
  "water",
];

const KIND_URL: Record<ReminderKind, string> = {
  wake: "/today",
  workout: "/today",
  meal: "/today",
  water: "/today",
  walk: "/today",
  mobility: "/today",
  eye_rest: "/today",
  movement: "/today",
  sleep: "/me/sleep",
  check_in: "/me/recovery",
  assessment: "/me/recovery",
};

export function reminderBody(kind: ReminderKind, activityTitle: string | null = null, offsetMin: number | null = null): string {
  return bodyFor({ kind, activityTitle, offsetMin });
}

export const TEST_NOTIFICATION: ReminderNotification = {
  title: "PULSE",
  body: "This is a test. Reminders are working on this device.",
  tag: "pulse-test",
  url: "/me/notifications",
  kinds: [],
  ruleIds: [],
};

/** Coalesce everything due right now into one notification (one buzz, never a burst). */
export function buildNotification(due: readonly DueReminder[]): ReminderNotification | null {
  if (due.length === 0) return null;
  const sorted = [...due].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind));
  const first = sorted[0];
  const kinds = [...new Set(sorted.map((d) => d.kind))];
  const others = kinds.filter((k) => k !== first.kind);
  const body = others.length === 0 ? bodyFor(first) : `${bodyFor(first)} Also: ${others.map((k) => SHORT_LABEL[k]).join(", ")}.`;
  return {
    title: "PULSE",
    body,
    tag: kinds.length === 1 ? `pulse-${first.kind}` : "pulse-reminders",
    url: kinds.length === 1 ? KIND_URL[first.kind] : "/today",
    kinds,
    ruleIds: sorted.map((d) => d.ruleId),
  };
}
