import { formatMinute } from "@/lib/time";
import type { Schedule } from "./types";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function describeWeekdays(weekdays: readonly number[] | undefined): string {
  if (!weekdays || weekdays.length === 0 || weekdays.length === 7) return "every day";
  const set = [...new Set(weekdays)].sort((a, b) => a - b);
  if (set.join() === "1,2,3,4,5") return "weekdays";
  if (set.join() === "0,6") return "weekends";
  return set.map((d) => DAY_NAMES[d]).join(", ");
}

function everyLabel(min: number): string {
  if (min % 60 === 0) return min === 60 ? "hour" : `${min / 60} hours`;
  return `${min} min`;
}

const CATEGORY_WORDS: Record<string, string> = {
  gym: "gym",
  run: "run",
  yoga: "yoga",
  meal: "meal",
  mobility: "mobility",
  walk: "walk",
  wind_down: "wind-down",
};

/** A schedule in plain words, for the rules list. */
export function describeSchedule(s: Schedule): string {
  if (s.type === "fixed") return `${formatMinute(s.minute)}, ${describeWeekdays(s.weekdays)}`;
  if (s.type === "interval") {
    return `Every ${everyLabel(s.everyMin)}, ${formatMinute(s.fromMinute)} to ${formatMinute(s.toMinute)}, ${describeWeekdays(s.weekdays)}`;
  }
  const cats = (Array.isArray(s.category) ? s.category : [s.category]).map((c) => CATEGORY_WORDS[c] ?? c.replace("_", " "));
  const what = cats.length > 1 ? `${cats.slice(0, -1).join(", ")} or ${cats[cats.length - 1]}` : cats[0];
  const when = s.offsetMin === 0 ? "at the start of" : s.offsetMin < 0 ? `${-s.offsetMin} min before` : `${s.offsetMin} min after the start of`;
  return `${when[0].toUpperCase()}${when.slice(1)} planned ${what}`;
}
