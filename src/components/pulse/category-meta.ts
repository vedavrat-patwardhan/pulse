// Shared display metadata for activity / routine categories (mirrors the RoutineCategory enum).
export const CATEGORIES = [
  "wake",
  "hydration",
  "breathwork",
  "mobility",
  "gym",
  "run",
  "yoga",
  "meal",
  "work",
  "walk",
  "wind_down",
  "sleep",
  "check_in",
  "custom",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  wake: "Wake",
  hydration: "Hydration",
  breathwork: "Breathwork",
  mobility: "Mobility",
  gym: "Gym",
  run: "Run",
  yoga: "Yoga",
  meal: "Meal",
  work: "Work",
  walk: "Walk",
  wind_down: "Wind-down",
  sleep: "Sleep",
  check_in: "Check-in",
  custom: "Other",
};

/** Calendar/event tone (index into --chart-1..5) so categories read consistently across screens. */
export const CATEGORY_TONE: Record<Category, 1 | 2 | 3 | 4 | 5> = {
  wake: 3,
  hydration: 4,
  breathwork: 2,
  mobility: 2,
  gym: 1,
  run: 1,
  yoga: 2,
  meal: 3,
  work: 4,
  walk: 5,
  wind_down: 4,
  sleep: 4,
  check_in: 5,
  custom: 5,
};

/** Background blocks render as quiet bands, not tasks (the shift engine also ignores them). */
export function isBackgroundCategory(c: Category): boolean {
  return c === "work";
}
