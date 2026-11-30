import type { RoutineCategory } from "@/modules/routine/domain/categories";
import { toHHMM } from "./hhmm";

// Which routine items does "remove my 4 PM snack" mean? Pure matching rules.

export type MatchableItem = { title: string; category: RoutineCategory; startMinute: number };
export type ItemMatcher = { title?: string; category?: RoutineCategory; startMinute?: number };

const words = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/** True when `query`'s words appear, in order and adjacent, inside `title`'s words ("snack" matches "Evening snack"). */
export function titleMatches(title: string, query: string): boolean {
  const t = words(title);
  const q = words(query);
  if (q.length === 0 || q.length > t.length) return false;
  for (let i = 0; i + q.length <= t.length; i++) {
    if (q.every((w, j) => t[i + j] === w)) return true;
  }
  return false;
}

/** Every given criterion must match; a matcher with no criteria matches nothing (never "everything"). */
export function matchesItem(item: MatchableItem, matcher: ItemMatcher): boolean {
  if (matcher.title === undefined && matcher.category === undefined) return false;
  if (matcher.title !== undefined && !titleMatches(item.title, matcher.title)) return false;
  if (matcher.category !== undefined && item.category !== matcher.category) return false;
  if (matcher.startMinute !== undefined && item.startMinute !== matcher.startMinute) return false;
  return true;
}

/** "Snack (16:00)" - how a removal is named in receipts and replies. */
export function itemLabel(item: { title: string; startMinute: number }): string {
  return `${item.title} (${toHHMM(item.startMinute)})`;
}

/** Plain-words recurrence for the model ("Every day", "Mon, Tue", "3 specific dates"). */
export function describeRecurrence(
  rec: { type: "daily" } | { type: "weekly"; days: number[] } | { type: "dates"; dates: string[] } | null,
): string {
  if (!rec) return "Unknown";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  switch (rec.type) {
    case "daily":
      return "Every day";
    case "weekly": {
      const days = [...new Set(rec.days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      return days.map((d) => names[d]).join(", ");
    }
    case "dates":
      return `${rec.dates.length} specific date${rec.dates.length === 1 ? "" : "s"}`;
  }
}
