/** "1h 05m", "42 min", "0:45". Null in, em dash out (missing data is never 0). */
export function formatDuration(sec: number | null | undefined): string {
  if (sec == null) return "—";
  const m = Math.round(sec / 60);
  if (m < 1) return `${Math.max(0, Math.round(sec))} s`;
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

export function formatKg(n: number | null | undefined): string {
  if (n == null) return "—";
  return `${Number.isInteger(n) ? n : Math.round(n * 10) / 10} kg`;
}

export function formatVolume(kg: number | null | undefined): string {
  if (kg == null) return "—";
  return kg >= 1000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg)} kg`;
}

export function formatKm(m: number | null | undefined): string {
  if (m == null) return "—";
  return `${(m / 1000).toFixed(2)} km`;
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Mon 30 Nov" from a "YYYY-MM-DD" local date. */
export function shortDate(localDate: string): string {
  const d = new Date(`${localDate}T00:00:00Z`);
  return `${DAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`;
}

export function weekdayName(dayOfWeek: number): string {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dayOfWeek] ?? "";
}

/** "8–12", "10", or "" when there is no rep target. */
export function repRange(min: number | null, max: number | null): string {
  if (min == null && max == null) return "";
  if (min == null || max == null || min === max) return String(max ?? min);
  return `${min}–${max}`;
}

export const PR_LABEL: Record<string, string> = {
  max_weight: "Heaviest weight",
  est_1rm: "Estimated 1RM",
  max_reps: "Most reps",
  max_duration: "Longest hold",
};

export function formatPr(p: { type: string; qualifier: string; value: number; unit: string }): string {
  if (p.type === "max_reps") return `${p.value} reps${p.qualifier.startsWith("reps@") ? ` at ${p.qualifier.slice(5)}` : ""}`;
  if (p.unit === "sec") return `${p.value} s`;
  return `${p.value} ${p.unit}`;
}
