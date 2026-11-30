import type { QuietHours } from "./types";

type Row = { quietHoursStartMinute: number | null; quietHoursEndMinute: number | null; reminderPrefs: unknown };

/**
 * Quiet hours as stored: the times live in the UserSettings columns, the on/off switch in
 * `reminderPrefs.quietHours.enabled` (so turning it off keeps the times). Without a switch
 * value, quiet hours are on when both times are set. Null when there are no usable times.
 */
export function quietHoursFromSettings(row: Row): QuietHours | null {
  if (row.quietHoursStartMinute === null || row.quietHoursEndMinute === null) return null;
  const prefs = row.reminderPrefs;
  const q = prefs && typeof prefs === "object" && !Array.isArray(prefs) ? (prefs as Record<string, unknown>).quietHours : undefined;
  const flag = q && typeof q === "object" ? (q as Record<string, unknown>).enabled : undefined;
  return { enabled: typeof flag === "boolean" ? flag : true, startMinute: row.quietHoursStartMinute, endMinute: row.quietHoursEndMinute };
}
