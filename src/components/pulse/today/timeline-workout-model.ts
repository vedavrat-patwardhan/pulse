import { DEFAULT_TEMPLATES } from "@/modules/routine/domain/defaults";
import type { WorkoutFlow } from "@/modules/training/domain/flow";

export type TimelineBlock = {
  id: string;
  title: string;
  category: string;
  status: string;
  plannedStartMinute: number;
  plannedEndMinute: number;
  description?: string | null;
};

export type TimelineExercise = {
  name: string;
  seconds?: number | null;
  sets?: number;
  repsMin?: number | null;
  repsMax?: number | null;
  restSec?: number;
  notes?: string | null;
};

export type TimelineWorkout = {
  id: string;
  kind: string;
  title: string;
  startMinute: number | null;
  durationMin: number | null;
  flow: WorkoutFlow | null;
  summary: string | null;
  session: { id: string; status: string } | null;
  exercises: TimelineExercise[];
};

const DEFAULT_MAIN = new Set(DEFAULT_TEMPLATES.flatMap(({ items }) =>
  items.filter(({ category }) => category === "gym" || category === "run" || category === "yoga").map(({ title }) => title),
));

export const isDefaultWorkoutBlock = (block: TimelineBlock) => block.status === "upcoming" && DEFAULT_MAIN.has(block.title);

/** Display the programme in the routine's main workout slot, unless a custom time moves it. */
export function workoutSlot(activities: TimelineBlock[], workout: TimelineWorkout) {
  const upcoming = activities.filter((block) => block.status === "upcoming");
  const exact = upcoming.find((block) => block.category === workout.kind &&
    (workout.startMinute === null ? block.title === workout.title : block.plannedStartMinute === workout.startMinute));
  const defaultSlot = upcoming.find((block) => DEFAULT_MAIN.has(block.title));
  const sameKind = upcoming.filter((block) => block.category === workout.kind);
  const onlyTrainingBlock = (workout.kind === "gym" || workout.kind === "run") && workout.startMinute === null && sameKind.length === 1
    ? sameKind[0]
    : undefined;
  return (exact ?? onlyTrainingBlock ?? defaultSlot)?.id;
}

export function workoutMinute(activities: TimelineBlock[], workout: TimelineWorkout, slot: string | undefined) {
  return workout.startMinute ?? activities.find((block) => block.id === slot)?.plannedStartMinute ?? null;
}
