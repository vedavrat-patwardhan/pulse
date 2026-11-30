// "HH:MM" <-> minutes since local midnight.

const HHMM = /^(\d{1,2}):(\d{2})$/;

/** "16:00" -> 960. Null for anything that is not a clock time (0:00 to 23:59). */
export function parseHHMM(value: string): number | null {
  const m = HHMM.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** 960 -> "16:00". Minutes past midnight wrap to the clock time of the next day. */
export function toHHMM(minute: number): string {
  const wrapped = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}
