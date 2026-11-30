import { instantToLocalMinute } from "@/lib/time";
import { toHHMM } from "../../domain/hhmm";

export const r0 = (n: number) => Math.round(n);
export const r1 = (n: number) => Math.round(n * 10) / 10;

/** "HH:MM" local clock time of an instant in the user's timezone, relative to local date `date`. */
export function clockOf(instant: Date | null | undefined, date: string, tz: string): string | null {
  return instant ? toHHMM(instantToLocalMinute(instant, date, tz)) : null;
}

/** Drops null / undefined / empty-array fields so tool results stay compact. */
export function compact<T>(value: T): T {
  if (Array.isArray(value)) return value.map(compact) as T;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined) continue;
      out[k] = compact(v);
    }
    return out as T;
  }
  return value;
}
