import type { GymPlan } from "@/modules/gym/model";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/button";
import { flowKind } from "@/modules/training/domain/flow";
import { formatMinute } from "@/lib/time";
import { CATEGORY_LABEL, type Category } from "../category-meta";
import { FlowSteps, WorkoutStartButton } from "../training/coach-ui";
import { repRange } from "../training/format";
import { KIND_LABEL, sessionHref } from "../training/routes";
import { durationLabel, sortActivities } from "./activity-model";
import { workoutMinute, workoutSlot, type TimelineBlock, type TimelineExercise, type TimelineWorkout } from "./timeline-workout-model";

function secondsLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return [minutes ? `${minutes} min` : null, remainder ? `${remainder} s` : null].filter(Boolean).join(" ");
}

function ExerciseList({ exercises }: { exercises: TimelineExercise[] }) {
  return (
    <ol className="divide-y divide-border border-y border-border">
      {exercises.map((exercise, index) => {
        const reps = repRange(exercise.repsMin ?? null, exercise.repsMax ?? null);
        return (
          <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2 text-sm">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="font-medium">{exercise.name}</p>
              {exercise.notes && <p className="text-muted-foreground">{exercise.notes}</p>}
            </div>
            <p className="tabular-nums text-muted-foreground">
              {exercise.sets && exercise.sets > 1 ? `${exercise.sets} × ` : null}
              {exercise.seconds ? secondsLabel(exercise.seconds) : reps ? `${reps} reps` : null}
              {exercise.restSec ? ` · ${secondsLabel(exercise.restSec)} rest` : null}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

function Details({ children, label = "See exercises" }: { children: React.ReactNode; label?: string }) {
  return (
    <details className="group/details mt-1">
      <summary className="flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="size-4 group-open/details:rotate-180" />
        {label}
      </summary>
      <div className="pb-2">{children}</div>
    </details>
  );
}

export function RoutineDetails({ block, exercises }: { block: TimelineBlock; exercises?: TimelineExercise[] }) {
  return (
    <>
      {block.description && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground [overflow-wrap:anywhere]">{block.description}</p>}
      {!!exercises?.length && <Details><ExerciseList exercises={exercises} /></Details>}
    </>
  );
}

export function WorkoutRow({ workout, minute, date, today, activityId, onEdit, completion }: {
  workout: TimelineWorkout; minute: number | null; date: string; today: string; activityId?: string; onEdit?: () => void;
  completion?: React.ReactNode;
}) {
  const { flow, summary, exercises, session } = workout;
  const hasDetails = flow !== null || exercises.length > 0;
  const kind = flowKind.safeParse(workout.kind);
  return (
    <li className="border-b border-border bg-primary/5 px-3 py-3 sm:px-4">
      <div className="flex items-start gap-3">
        <span className="w-12 shrink-0 pt-0.5 text-[13px] text-muted-foreground tabular-nums">{minute === null ? "—" : formatMinute(minute)}</span>
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="font-medium">{workout.title}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {KIND_LABEL[workout.kind] ?? "Workout"}
            {workout.durationMin !== null && ` · ${durationLabel(workout.durationMin)}`}
            {minute === null && workout.kind !== "rest" && " · Time not set"}
          </p>
          {summary && <p className="mt-1 text-sm text-muted-foreground">{summary}</p>}
          {hasDetails && (
            <Details label={workout.kind === "yoga" ? "See yoga sequence" : undefined}>
              {flow ? <FlowSteps flow={flow} /> : <ExerciseList exercises={exercises} />}
            </Details>
          )}
          {date === today && !session && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {kind.success && <WorkoutStartButton id={workout.id} kind={kind.data} date={date} activityId={activityId} />}
              {onEdit && <Button size="sm" variant="ghost" className="min-h-11" onClick={onEdit}>Edit activity</Button>}
            </div>
          )}
          {completion}
          {date === today && session?.status === "in_progress" && (
            <Link className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primary" href={sessionHref(workout.kind, session.id)}>Resume workout</Link>
          )}
        </div>
      </div>
    </li>
  );
}

type PreviewBlock = TimelineBlock & { sortOrder: number; isOptional: boolean };

export function GymPreview({ plans, today }: { plans: GymPlan[]; today: boolean }) {
  return plans.map(plan => (
    <div className="mb-3 rounded-xl border border-border bg-card px-4 py-3" key={plan.id}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Gym · {plan.exercises.length} exercises</p>
          <h3 className="font-medium [overflow-wrap:anywhere]">{plan.title}</h3>
        </div>
        <a className="flex min-h-11 shrink-0 items-center text-sm font-medium text-primary" href={today ? "/gym/index.html#/home" : "/gym/index.html#/plan"}>{today ? "Open Gym" : "View plan"}</a>
      </div>
      <Details><ExerciseList exercises={plan.exercises} /></Details>
    </div>
  ));
}

export function UpcomingTimeline({ date, today, activities, workout, routine, vacation, gym = [] }: {
  gym?: GymPlan[];
  date: string;
  today: string;
  activities: PreviewBlock[];
  workout: TimelineWorkout | null;
  routine: Record<string, TimelineExercise[]>;
  vacation: boolean;
}) {
  const slot = workout ? workoutSlot(activities, workout) : undefined;
  const minute = workout ? workoutMinute(activities, workout, slot) : null;
  const skipped = activities.some((block) => block.id === slot && block.status === "skipped");
  const rows = sortActivities(activities).filter((block) => skipped || block.id !== slot);
  const position = minute === null ? -1 : rows.findIndex((block) => block.plannedStartMinute >= minute);
  const workoutRow = workout && !skipped && <WorkoutRow key="workout" workout={workout} minute={minute} date={date} today={today} />;
  return (
    <section aria-label="Timeline">
      <h2 className="mb-3 text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Timeline</h2>
      {vacation && <p className="mb-3 text-sm text-muted-foreground">You’re on vacation this day.</p>}
      <GymPreview plans={gym} today={false} />
      {rows.length === 0 && !gym.length && !workout && !vacation && <p className="border-t border-border pt-4 text-sm text-muted-foreground">Nothing is scheduled for this day.</p>}
      <ul className="border-t border-border">
        {rows.map((block, index) => (
          <ActivityWithWorkout key={block.id} block={block} exercises={routine[block.category]} workout={index === position ? workoutRow : null} />
        ))}
        {position < 0 && workoutRow}
      </ul>
    </section>
  );
}

function ActivityWithWorkout({ block, exercises, workout }: {
  block: PreviewBlock;
  exercises?: TimelineExercise[];
  workout: React.ReactNode;
}) {
  return (
    <>
      {workout}
      <li className="flex gap-3 border-b border-border px-3 py-3 sm:px-4">
        <span className="w-12 shrink-0 pt-0.5 text-[13px] text-muted-foreground tabular-nums">{formatMinute(block.plannedStartMinute)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] [overflow-wrap:anywhere]">{block.title}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">
            {CATEGORY_LABEL[block.category as Category]} · {durationLabel(block.plannedEndMinute - block.plannedStartMinute)}
            {block.isOptional && " · Optional"}
          </p>
          <RoutineDetails block={block} exercises={exercises} />
        </div>
      </li>
    </>
  );
}
