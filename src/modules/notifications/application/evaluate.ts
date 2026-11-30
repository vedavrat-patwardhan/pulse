import { buildNotification } from "../domain/copy";
import { dueReminders } from "../domain/due";
import type { PlannedForDue, QuietHours, ReminderNotification, RuleForDue } from "../domain/types";

/** What is due for one user right now, as a single coalesced notification. Pure. */
export function evaluateUser(input: {
  rules: readonly RuleForDue[];
  nowUtc: Date;
  tz: string;
  quietHours: QuietHours | null;
  todaysActivities: readonly PlannedForDue[];
  /** The user's local today is inside a vacation: nothing is due. */
  onVacation?: boolean;
}): ReminderNotification | null {
  if (input.onVacation) return null;
  const lastIntervalSend = input.rules
    .filter((r) => r.schedule.type === "interval" && r.lastSentAt)
    .reduce<Date | null>((latest, r) => (latest && latest > r.lastSentAt! ? latest : r.lastSentAt), null);
  return buildNotification(dueReminders({ ...input, lastSentAt: lastIntervalSend }));
}
