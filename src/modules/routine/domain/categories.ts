export const ROUTINE_CATEGORIES = [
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

export type RoutineCategory = (typeof ROUTINE_CATEGORIES)[number];

/**
 * "Background" categories are time blocks the user lives inside rather than tasks they
 * start and finish. `work` is one: a snack or a walk may sit inside it on purpose, so the
 * shift engine ignores it for collision purposes and never moves it.
 */
export const BACKGROUND_CATEGORIES: readonly RoutineCategory[] = ["work"];

export function isBackground(category: RoutineCategory): boolean {
  return BACKGROUND_CATEGORIES.includes(category);
}
