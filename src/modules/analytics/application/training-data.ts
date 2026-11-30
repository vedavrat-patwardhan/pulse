import type { Ctx } from "@/lib/context";
import { fromDbDate } from "@/lib/local-date";
import { localDayBounds } from "@/lib/time";
import { completedSessions, personalRecords, workingSets } from "../infrastructure/analytics-repository";
import type { PrRecord } from "../domain/pr";
import type { RunRecord } from "../domain/running";
import type { SetRecord } from "../domain/strength";

export type TrainingSessionRef = { id: string; date: string; kind: string; distanceM: number | null; durationSec: number | null };

export type TrainingData = {
  /** Working sets with a load and reps, from completed sessions. */
  sets: SetRecord[];
  sessions: TrainingSessionRef[];
  runs: RunRecord[];
  prs: PrRecord[];
};

/** Raw training facts for a local date range, shared by Insights and Reports. */
export async function getTrainingData(ctx: Ctx, from: string, to: string): Promise<TrainingData> {
  const start = localDayBounds(from, ctx.tz).start;
  const end = localDayBounds(to, ctx.tz).end;
  const [sets, sessions, prs] = await Promise.all([
    workingSets(ctx.userId, from, to),
    completedSessions(ctx.userId, from, to),
    personalRecords(ctx.userId, start, end),
  ]);
  const refs: TrainingSessionRef[] = sessions.map((s) => ({
    id: s.id,
    date: fromDbDate(s.localDate),
    kind: s.kind,
    distanceM: s.distanceM,
    durationSec: s.durationSec,
  }));
  return {
    sets: sets.map((s) => ({
      date: fromDbDate(s.sessionExercise.session.localDate),
      exerciseId: s.sessionExercise.exerciseId,
      exercise: s.sessionExercise.exercise.name,
      weightKg: s.weightKg as number,
      reps: s.reps as number,
    })),
    sessions: refs,
    runs: refs.filter((s) => s.kind === "run").map((s) => ({ date: s.date, distanceM: s.distanceM, durationSec: s.durationSec })),
    prs: prs.map((p) => ({
      id: p.id,
      exercise: p.exercise.name,
      type: p.type,
      qualifier: p.qualifier,
      value: p.value,
      unit: p.unit,
      achievedAt: p.achievedAt.toISOString(),
    })),
  };
}
