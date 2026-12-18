import { eventData } from "@/modules/day/application/activities";
import "server-only";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import { toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { writeWorkoutSets } from "@/modules/training/application/sessions";
import { readRecording, recordingSchema, summarizeRecording, type Recording } from "./recording";

export async function importRecording({ userId, tz }: Ctx, input: unknown, now = Date.now()) {
  const data = recordingSchema.parse(input);
  if (data.end > now + 120000) throw new InvalidInputError("Check the time on your watch.");
  const { id, segments } = data;
  const startedAt = new Date(data.start);
  const endedAt = new Date(data.end);
  const summary = summarizeRecording(data);
  const durationSec = summary.workSec + summary.restSec;
  const result = await db.$transaction(async tx => {
    const localDate = toDbDate(todayIn(tz, startedAt));
    const pausedMs = Math.max(0, data.end - data.start - durationSec * 1000);
    const template = data.templateId ? await tx.sessionTemplate.findFirst({
      where: { id: data.templateId, userId, kind: data.kind, deletedAt: null },
      select: { id: true, planId: true },
    }) : null;
    const ids = [...new Set(segments.flatMap(s => s.exerciseId ? [s.exerciseId] : []))];
    const exercises = ids.length ? await tx.exercise.findMany({
      where: { id: { in: ids }, deletedAt: null, OR: [{ userId }, { userId: null }] },
      select: { id: true },
    }) : [];
    const allowed = new Set(exercises.map(e => e.id));
    // A downloaded custom exercise might have been deleted while the watch was offline.
    // Keep the interval by name, but never create a relation to an inaccessible row.
    for (const s of segments) if (s.exerciseId && !allowed.has(s.exerciseId)) delete s.exerciseId;
    const inserted = await tx.trainingSession.createMany({
      data: [{
        id, userId, kind: data.kind, sessionTemplateId: template?.id, planId: template?.planId,
        localDate, status: "completed", startedAt, endedAt,
        pausedMs, durationSec,
        distanceM: data.meters, avgHr: summary.avgHr, maxHr: summary.maxHr,
        prescription: { workoutTitle: data.title, watch: data },
      }], skipDuplicates: true,
    });
    if (!inserted.count) {
      const row = await tx.trainingSession.findFirst({ where: { id, userId, startedAt, deletedAt: null }, select: { prescription: true } });
      if (readRecording(row?.prescription)?.id !== id) throw new InvalidInputError("Invalid session reference.");
      return false;
    }
    const entries: Parameters<typeof writeWorkoutSets>[4] = [];
    for (const s of segments) {
      if (s.rest || s.skipped || !s.exerciseId) continue;
      if (entries.at(-1)?.exerciseId !== s.exerciseId) entries.push({ exerciseId: s.exerciseId, sets: [] });
      entries.at(-1)!.sets.push({ reps: s.reps ?? null, weightKg: s.kg ?? null, durationSec: s.reps ? null : s.seconds });
    }
    await writeWorkoutSets(tx, userId, id, endedAt, entries);
    // An offline upload must never overwrite a phone edit, a skipped block or another session.
    if (data.activityId && data.activityVersion) {
      const updated = await tx.plannedActivity.updateMany({
        where: {
          userId, id: data.activityId, version: data.activityVersion, deletedAt: null, dailyPlan: { userId, localDate },
          status: "upcoming", trainingSessionId: null, actualStartAt: null,
          category: data.kind === "mobility" ? { in: ["mobility", "walk"] } : data.kind,
        },
        data: {
          status: "completed", actualStartAt: startedAt, actualEndAt: endedAt, trainingSessionId: id,
          pausedMs, actualDurationMin: Math.round(durationSec / 60), version: { increment: 1 },
        },
      });
      if (updated.count) await tx.activityEvent.create({ data: eventData(userId, data.activityId, {
        type: "completed", at: endedAt, payload: { mode: "watch", pausedMs },
      }) });
    }
    return true;
  });
  return { id, created: result };
}

export async function watchHistory(ctx: Ctx, take = 12): Promise<Recording[]> {
  const rows = await db.trainingSession.findMany({
    where: { userId: ctx.userId, deletedAt: null, status: "completed", prescription: { path: ["watch", "id"], string_contains: "" } },
    orderBy: { startedAt: "desc" }, take, select: { prescription: true },
  });
  return rows.flatMap(row => readRecording(row.prescription) ?? []);
}

export async function tempoWatchContext(ctx: Ctx) {
  return (await watchHistory(ctx, 3)).map(s => ({
    date: todayIn(ctx.tz, new Date(s.start)), workout: s.title, ...summarizeRecording(s),
    sets: s.segments.filter(a => !a.rest && !a.skipped).slice(0, 24).map(a => [a.name, a.reps ?? null, a.kg ?? null, a.seconds]),
  }));
}
