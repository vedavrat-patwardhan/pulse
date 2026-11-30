import type { Recurrence } from "./recurrence";
import type { RoutineCategory } from "./categories";

// APP-DEFAULT routine templates: generic configuration shipped with the app, created for a
// user at onboarding. Personal values never live here.
//
// Overlaps by design:
// - `work` is a "background" block (see categories.ts). The snack sits inside the
//   afternoon work block on purpose, and the shift engine ignores work for collisions.
// - "Optional plant protein" (07:30, 5 min) co-occurs with the cooldown.
// Sleep is a 5-minute marker at 22:00; the sleep itself is logged separately (Phase 5).

export type DefaultItem = {
  title: string;
  category: RoutineCategory;
  startMinute: number;
  durationMin: number;
  isFixed?: boolean;
  isOptional?: boolean;
  description?: string;
  links?: Record<string, string>;
};

export type DefaultTemplate = {
  name: string;
  recurrence: Recurrence;
  priority: number;
  items: DefaultItem[];
};

const at = (h: number, m = 0) => h * 60 + m;

const wake: DefaultItem = { title: "Wake up", category: "wake", startMinute: at(5), durationMin: 5, isFixed: true };
const morningCore: DefaultItem[] = [
  { title: "Preparation & hydration", category: "hydration", startMinute: at(5, 5), durationMin: 35 },
  { title: "Gentle pranayama", category: "breathwork", startMinute: at(5, 40), durationMin: 12 },
  { title: "Yoga & mobility", category: "mobility", startMinute: at(5, 52), durationMin: 18 },
];
const cooldown = (startMinute = at(7, 25)): DefaultItem => ({
  title: "Cooldown & preparation",
  category: "custom",
  startMinute,
  durationMin: 20,
});
const plantProtein: DefaultItem = {
  title: "Optional plant protein",
  category: "meal",
  startMinute: at(7, 30),
  durationMin: 5,
  isOptional: true,
};
const breakfast: DefaultItem = { title: "Breakfast", category: "meal", startMinute: at(9, 30), durationMin: 30 };
const workMorning: DefaultItem = {
  title: "Work",
  category: "work",
  startMinute: at(10),
  durationMin: 210,
  isFixed: true,
};
const lunch: DefaultItem = { title: "Lunch", category: "meal", startMinute: at(13, 30), durationMin: 30 };
const postMealWalk: DefaultItem = { title: "Post-meal walk", category: "walk", startMinute: at(14), durationMin: 15 };
const workAfternoon: DefaultItem = {
  title: "Work",
  category: "work",
  startMinute: at(14, 15),
  durationMin: 195,
  isFixed: true,
};
const snack: DefaultItem = { title: "Snack", category: "meal", startMinute: at(16), durationMin: 15, isOptional: false };
const eveningTail: DefaultItem[] = [
  { title: "Dinner", category: "meal", startMinute: at(17, 45), durationMin: 45 },
  { title: "Short walk", category: "walk", startMinute: at(18, 30), durationMin: 15 },
  { title: "Wind-down", category: "wind_down", startMinute: at(20, 30), durationMin: 60 },
  { title: "Evening check-in", category: "check_in", startMinute: at(21, 30), durationMin: 10 },
  { title: "Sleep", category: "sleep", startMinute: at(22), durationMin: 5, isFixed: true },
];

const workDay = (): DefaultItem[] => [workMorning, workAfternoon];

function build(parts: DefaultItem[][]): DefaultItem[] {
  return parts.flat().sort((a, b) => a.startMinute - b.startMinute);
}

export const DEFAULT_TEMPLATES: readonly DefaultTemplate[] = [
  {
    name: "Gym day",
    recurrence: { type: "weekly", days: [1, 3, 5] },
    priority: 0,
    items: build([
      [wake, ...morningCore],
      [
        {
          title: "Main workout — gym",
          category: "gym",
          startMinute: at(6, 10),
          durationMin: 75,
          links: { sessionKind: "gym" },
        },
        cooldown(),
        plantProtein,
        breakfast,
      ],
      workDay(),
      [lunch, postMealWalk, snack],
      eveningTail,
    ]),
  },
  {
    name: "Run day",
    recurrence: { type: "weekly", days: [2, 4] },
    priority: 0,
    items: build([
      [wake, ...morningCore],
      [
        {
          title: "Easy run / run-walk",
          category: "run",
          startMinute: at(6, 10),
          durationMin: 50,
          links: { sessionKind: "run" },
        },
        cooldown(at(7)),
        plantProtein,
        breakfast,
      ],
      workDay(),
      [lunch, postMealWalk, snack],
      eveningTail,
    ]),
  },
  {
    name: "Yoga & recovery day",
    recurrence: { type: "weekly", days: [6] },
    priority: 0,
    items: build([
      [wake, ...morningCore],
      [
        {
          title: "Yoga, mobility & recovery",
          category: "yoga",
          startMinute: at(6, 10),
          durationMin: 60,
          links: { sessionKind: "yoga" },
        },
        cooldown(),
        plantProtein,
        breakfast,
      ],
      [lunch, postMealWalk, snack],
      eveningTail,
    ]),
  },
  {
    name: "Rest day",
    recurrence: { type: "weekly", days: [0] },
    priority: 0,
    items: build([
      [wake, ...morningCore],
      [{ title: "Easy walk", category: "walk", startMinute: at(7), durationMin: 30 }, plantProtein, breakfast],
      [lunch, postMealWalk, snack],
      eveningTail,
    ]),
  },
];
