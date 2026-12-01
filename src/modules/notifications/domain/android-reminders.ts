import type { RuleForDue, Schedule } from "./types";

export function handlesAndroidAlarm<T extends Pick<RuleForDue, "kind" | "schedule">>(rule: T): rule is T & {
  kind: "water" | "movement" | "walk";
  schedule: Extract<Schedule, { type: "interval" | "fixed" }>;
} {
  return (rule.kind === "water" || rule.kind === "movement" || rule.kind === "walk") && rule.schedule.type !== "activity";
}
