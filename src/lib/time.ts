import { TZDate } from "@date-fns/tz";

// Pure time helpers. All day logic goes through here (see docs/01 "Time and timezones").
// Planned times are wall-clock minutes since local midnight of a `localDate`
// (0-1439, or up to 2879 for after-midnight) and only become instants on demand.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDate(date: string): [number, number, number] {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid local date "${date}", expected YYYY-MM-DD.`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const pad = (n: number) => String(n).padStart(2, "0");

export const DEFAULT_TZ = "Asia/Kolkata";

/** True when `tz` is an IANA zone the runtime understands (Intl accepts it and TZDate yields a real date). */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return !Number.isNaN(new TZDate(0, tz).getTime());
  } catch {
    return false;
  }
}

/** `tz` when valid, else the app default. */
export const safeTimeZone = (tz: unknown): string => (isValidTimeZone(tz) ? tz : DEFAULT_TZ);

/** Today's local date in `tz` as "YYYY-MM-DD". */
export function todayIn(tz: string, now: Date = new Date()): string {
  const d = new TZDate(now.getTime(), tz);
  return `${String(d.getFullYear()).padStart(4, "0")}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** UTC instants for local midnight of `date` and of the next day (end is exclusive). */
export function localDayBounds(date: string, tz: string): { start: Date; end: Date } {
  const [y, m, d] = parseDate(date);
  const start = new TZDate(y, m - 1, d, 0, 0, 0, tz);
  const end = new TZDate(y, m - 1, d + 1, 0, 0, 0, tz);
  return { start: new Date(start.getTime()), end: new Date(end.getTime()) };
}

/** Instant of wall-clock `minute` on local `date`. `minute` >= 1440 rolls into the next day(s). */
export function plannedToInstant(date: string, minute: number, tz: string): Date {
  const [y, m, d] = parseDate(date);
  return new Date(new TZDate(y, m - 1, d, 0, minute, 0, tz).getTime());
}

/** Wall-clock minutes (floored) of `instant` relative to local midnight of `date`; negative before, >=1440 after. */
export function instantToLocalMinute(instant: Date, date: string, tz: string): number {
  const [y, m, d] = parseDate(date);
  const local = new TZDate(instant.getTime(), tz);
  const dayDiff = Math.round(
    (Date.UTC(local.getFullYear(), local.getMonth(), local.getDate()) - Date.UTC(y, m - 1, d)) /
      86_400_000,
  );
  return dayDiff * 1440 + local.getHours() * 60 + local.getMinutes();
}

/** "05:40". Minutes >= 1440 wrap to the clock time of the next day. */
export function formatMinute(minute: number): string {
  const wrapped = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(wrapped / 60))}:${pad(wrapped % 60)}`;
}

/** Whole minutes between start and end, minus paused time; never negative. */
export function durationMinutes(start: Date, end: Date, pausedMs = 0): number {
  return Math.max(0, Math.round((end.getTime() - start.getTime() - pausedMs) / 60_000));
}
