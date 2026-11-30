import type { ReminderKind } from "@/modules/notifications/domain/types";

export const KIND_LABEL: Record<ReminderKind, string> = {
  wake: "Wake-up",
  sleep: "Sleep wind-down",
  check_in: "Daily check-in",
  workout: "Workout",
  meal: "Meals",
  movement: "Movement breaks",
  eye_rest: "Eye rest",
  water: "Water",
  walk: "Walk",
  mobility: "Mobility",
  assessment: "Assessments",
};

const GROUPS: { title: string; kinds: ReminderKind[] }[] = [
  { title: "Daily rhythm", kinds: ["wake", "sleep", "check_in"] },
  { title: "Training & meals", kinds: ["workout", "meal"] },
  { title: "Workday health", kinds: ["movement", "eye_rest", "water"] },
  { title: "Other", kinds: ["walk", "mobility", "assessment"] },
];

/** Groups with at least one rule, rules in the group's own order. */
export function groupRules<T extends { kind: ReminderKind }>(rules: readonly T[]): { title: string; rules: T[] }[] {
  return GROUPS.map((g) => ({
    title: g.title,
    rules: g.kinds.flatMap((k) => rules.filter((r) => r.kind === k)),
  })).filter((g) => g.rules.length > 0);
}

export const minuteToHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function hhmmToMinute(value: string | null): number | null {
  if (!value) return null;
  const [h, m] = value.split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}
