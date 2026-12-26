import { z } from "zod";
import { uuidv7 } from "uuidv7";
import { ensureProfileOnce, getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/time";
import { addDays, localDateSchema, toDbDate } from "@/lib/local-date";
import { readRecording } from "@/modules/wear/recording";
import { workoutTitle } from "@/modules/training/domain/flow";

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
const input = z.object({
  steps: z.record(localDateSchema, z.int().min(0).max(200000)).optional(),
  weight: z.tuple([z.int(), z.number().min(20).max(400)]).optional(),
  resting_hr: z.tuple([z.int(), z.number().min(25).max(220)]).optional(),
  export: z.boolean(),
});
const source = "device:health-connect";

export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return json({ error: "Sign in" }, 401);
  if (request.headers.get("x-pulse-owner") !== user.id || request.headers.get("sec-fetch-site") === "cross-site")
    return json({ error: "Account changed" }, 403);
  const { tz, onboardedAt } = await ensureProfileOnce(user.id);
  if (!onboardedAt) return json({ error: "Complete onboarding" }, 403);
  const raw = await request.text();
  if (raw.length > 4096) return json({ error: "Too large" }, 413);
  const parsed = input.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(raw))
      .catch(() => null),
  );
  if (!parsed.success) return json({ error: "Invalid health data" }, 400);
  const data = parsed.data;
  const today = todayIn(tz),
    userId = user.id,
    now = Date.now();
  const days = Object.entries(data.steps ?? {});
  if (days.some(([d]) => d < addDays(today, -7) || d > today)) return json({ error: "Check phone time" }, 400);
  const readings = (["weight", "resting_hr"] as const).flatMap((type) => {
    const row = data[type];
    return row ? [{ type, time: row[0], value: row[1] }] : [];
  });
  if (readings.some((r) => r.time > now + 120000 || r.time < now - 8 * 86400000))
    return json({ error: "Check phone time" }, 400);
  await db.$transaction(async (tx) => {
    for (const [date, steps] of days) {
      const key = { userId, localDate: toDbDate(date), source };
      const row = await tx.stepLog.findUnique({ where: { userId_localDate_source: key } });
      if (!row) await tx.stepLog.create({ data: { ...key, steps, id: uuidv7() } });
      else if (!row.deletedAt && row.steps !== steps)
        await tx.stepLog.update({ where: { id: row.id, userId }, data: { steps, version: { increment: 1 } } });
    }
    for (const { type, time, value } of readings) {
      const key = { userId, source, externalId: type + "-" + time };
      await tx.healthMetric.upsert({
        where: { userId_source_externalId: key },
        create: {
          ...key,
          id: uuidv7(),
          type,
          value,
          unit: type === "weight" ? "kg" : "bpm",
          measuredAt: new Date(time),
        },
        update: { value },
      });
    }
  });
  if (!data.export) return json({ workouts: [] });
  const sessions = await db.trainingSession.findMany({
    where: {
      userId,
      deletedAt: null,
      status: "completed",
      startedAt: { gte: new Date(now - 7 * 86400000) },
      endedAt: { lte: new Date(now) },
    },
    orderBy: { startedAt: "desc" },
    take: 20,
    select: {
      id: true,
      kind: true,
      updatedAt: true,
      startedAt: true,
      endedAt: true,
      prescription: true,
      sessionTemplate: { select: { name: true } },
    },
  });
  return json({
    workouts: sessions.flatMap((s) => {
      const start = s.startedAt.getTime(),
        end = s.endedAt!.getTime();
      if (end <= start || end - start > 86400000) return [];
      const w = readRecording(s.prescription);
      // Preserve sample times and keep each WebView message below the native bridge limit.
      const stride = Math.ceil((w?.heart.length || 1) / 3000);
      const heart = w?.heart.filter((_, i) => i % stride === 0).map(([t, v]) => [w.start + t * 1000, v]) ?? [];
      return [
        {
          id: s.id,
          version: s.updatedAt.getTime(),
          kind: s.kind,
          start,
          end,
          heart,
          title: (workoutTitle(s.prescription) || s.sessionTemplate?.name || "Pulse workout").slice(0, 160),
        },
      ];
    }),
  });
}
