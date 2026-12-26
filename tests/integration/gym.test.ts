import { createTestUsers, hasDb } from "./helpers";
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { saveGym, readGym, importChoices, tempoGymContext, gymForWatch } from "@/modules/gym/store";
import { listWorkoutsForDay } from "@/modules/training/application/sessions";
vi.mock("server-only", () => ({}));

// The standalone schema fixture has no auth.users table.
async function fixture() {
  if (process.env.PULSE_LOCAL_SCHEMA !== "1" || new URL(process.env.DATABASE_URL!).hostname !== "127.0.0.1")
    return createTestUsers(2);
  const ids = [randomUUID(), randomUUID()];
  await db.userProfile.createMany({ data: ids.map((id) => ({ id, goals: [] })) });
  return { ids, cleanup: () => db.userProfile.deleteMany({ where: { id: { in: ids } } }) };
}
it.skipIf(!hasDb)("mirrors revisions transactionally and isolates users", async () => {
  const { ids, cleanup } = await fixture();
  const a = { userId: ids[0], tz: "Asia/Kolkata" },
    b = { ...a, userId: ids[1] };
  try {
    const w = { id: "gym-1", d: "2026-12-26", name: "Legs", entries: [{ id: "q", sets: [{ r: 10, w: 30 }] }] };
    const doc = {
      baseRev: 0,
      labels: { q: "Squat" },
      state: { workouts: [w], routines: [{ id: "r", ex: [{ id: "q", sets: 2, reps: 8 }] }], extra: "retained" },
    };
    const writes = await Promise.all([saveGym(a, doc), saveGym(a, doc)]);
    expect(writes.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await readGym(a)).state).toMatchObject({ extra: "retained" });
    expect((await readGym(b)).state).toBeNull();
    expect(await saveGym(b, doc)).toMatchObject({ status: 200 });
    const [first] = await listWorkoutsForDay(a, w.d);
    expect(first.name).toBe("Legs");
    expect(await gymForWatch(a, w.d)).toHaveLength(1);
    expect(await importChoices(a)).toEqual([]);
    const id = randomUUID(),
      start = Date.UTC(2026, 11, 24, 3),
      end = start + 60000;
    await db.trainingSession.create({
      data: {
        id,
        userId: a.userId,
        kind: "gym",
        localDate: new Date("2026-12-24"),
        status: "completed",
        startedAt: new Date(start),
        endedAt: new Date(end),
        prescription: {
          workoutTitle: "Watch",
          watch: {
            id,
            kind: "gym",
            start,
            end,
            mode: "plan",
            title: "Watch",
            heart: [],
            segments: [{ name: "Row", reps: 8, kg: 20, seconds: 60, rest: false, skipped: false }],
          },
        },
      },
    });
    const imported = await importChoices(a);
    expect(imported).toMatchObject([{ id: "pulse:" + id, entries: [{ name: "Row", sets: [{ r: 8, w: 20 }] }] }]);
    expect(await importChoices(b)).toEqual([]);
    expect(await tempoGymContext(a)).toMatchObject([{ exercises: [["Squat", [[10, 30, null, null]]]] }]);
    w.entries[0].sets[0].r = 12;
    expect((await saveGym(a, { ...doc, baseRev: 1 })).status).toBe(200);
    expect(await tempoGymContext(a)).toMatchObject([{ exercises: [["Squat", [[12, 30, null, null]]]] }]);
    expect((await listWorkoutsForDay(a, w.d)).map((x) => x.id)).toEqual([first.id]);
    expect((await saveGym(a, { ...doc, baseRev: 2, state: { ...doc.state, workouts: [] } })).status).toBe(200);
    expect(await listWorkoutsForDay(a, w.d)).toHaveLength(0);
    expect(await listWorkoutsForDay(b, w.d)).toHaveLength(1);
  } finally {
    await cleanup();
  }
});

import { offerPulse, phoneHandoff, watchHandoff, readHandoff, finishHandoff } from "@/modules/gym/live";
import { todayIn } from "@/lib/time";
import { POST as health } from "@/app/api/android/health/route";
import { getUser } from "@/lib/auth";
vi.mock("@/lib/auth", () => ({
  getUser: vi.fn(),
  ensureProfileOnce: async () => ({ tz: "Asia/Kolkata", onboardedAt: new Date() }),
}));

it.skipIf(!hasDb)("locks a handoff to one watch, merges once and syncs Health Connect under one owner", async () => {
  const { ids, cleanup } = await fixture();
  const a = { userId: ids[0], tz: "Asia/Kolkata" },
    b = { ...a, userId: ids[1] };
  const now = Date.now(),
    d = todayIn(a.tz);
  try {
    const active = {
      id: "g1",
      d,
      name: "Full body",
      start: now - 120000,
      entries: [
        {
          id: "q",
          sets: [
            { r: 10, w: 20, done: true },
            { r: 10, w: 20 },
            { r: 10, w: 20 },
          ],
        },
      ],
    };
    const doc = { baseRev: 0, labels: { q: "Squat" }, state: { unit: "kg", active, workouts: [], routines: [] } };
    expect((await saveGym(a, doc)).status).toBe(200);
    await phoneHandoff(a, { action: "offer", workoutId: "g1", rev: 1 });
    const live = (await readHandoff(a))!;
    expect(live.items).toHaveLength(2);
    expect(live.workout.steps).toHaveLength(3);
    const claim = { action: "claim", transfer: live.transfer, id: randomUUID() };
    await expect(watchHandoff(b, claim)).rejects.toThrow();
    await watchHandoff(a, claim);
    await expect(watchHandoff(a, { ...claim, id: randomUUID() })).rejects.toThrow();
    expect((await saveGym(a, { ...doc, baseRev: 1 })).status).toBe(423);
    await watchHandoff(a, { ...claim, action: "tick", seq: 9, completed: 1 });
    await watchHandoff(a, { ...claim, action: "tick", seq: 7, completed: 0 });
    expect((await readHandoff(a))?.event?.completed).toBe(1);
    const segment = { name: "Squat", rest: false, skipped: false, reps: 9, kg: 25, seconds: 12 };
    const recording = {
      ...claim,
      kind: "gym",
      title: "Full body",
      mode: "plan",
      start: now - 60000,
      end: now,
      heart: [[10, 98]],
      segments: [segment, { ...segment, reps: 8 }],
    };
    expect(await finishHandoff(a, recording)).toMatchObject({ created: true });
    expect(await finishHandoff(a, recording)).toMatchObject({ created: false });
    expect((await readGym(a)).state).toMatchObject({
      active: null,
      workouts: [
        {
          entries: [
            {
              sets: [
                { r: 10, w: 20 },
                { r: 9, w: 25 },
                { r: 8, w: 25 },
              ],
            },
          ],
        },
      ],
    });
    expect(await db.trainingSession.findMany({ where: { userId: a.userId } })).toMatchObject([
      { avgHr: 98, prescription: { watch: { id: claim.id } } },
    ]);
    vi.mocked(getUser).mockResolvedValue({ id: a.userId } as NonNullable<Awaited<ReturnType<typeof getUser>>>);
    const sync = (owner: string) =>
      health(
        new Request("https://pulse.test/api/android/health", {
          method: "POST",
          headers: { "x-pulse-owner": owner },
          body: JSON.stringify({ steps: { [d]: 500 }, weight: [now, 70], resting_hr: [now, 58], export: true }),
        }),
      );
    expect((await sync(b.userId)).status).toBe(403);
    expect(await (await sync(a.userId)).json()).toMatchObject({
      workouts: [{ start: active.start, end: now, heart: [[now - 50000, 98]] }],
    });
    expect((await sync(a.userId)).status).toBe(200);
    expect(await db.stepLog.count({ where: { userId: a.userId } })).toBe(1);
    expect(await db.healthMetric.count({ where: { userId: a.userId } })).toBe(2);
  } finally {
    await cleanup();
  }
});

it.skipIf(!hasDb).each(["flow", "strength", "guided"])(
  "finishes a %s handoff on the original Pulse session",
  async (mode) => {
    const { ids, cleanup } = await fixture();
    const ctx = { userId: ids[0], tz: "Asia/Kolkata" };
    const now = Date.now(),
      id = randomUUID(),
      eid = randomUUID(),
      userId = ctx.userId,
      kind = mode === "guided" ? "yoga" : "gym";
    try {
      await db.exercise.create({
        data: {
          userId,
          id: eid,
          name: "Test",
          primaryMuscles: [],
          secondaryMuscles: [],
          kind: "strength",
          loadType: "weight",
        },
      });
      const prescription =
        mode === "flow"
          ? { flow: { kind, name: "Test", steps: [{ name: "Test", exerciseId: eid, sets: 2, reps: 10 }] } }
          : mode === "guided"
            ? { steps: [{ name: "Test", exerciseId: eid, durationSec: 60 }] }
            : {};
      await db.trainingSession.create({
        data: {
          id,
          userId,
          kind,
          status: "in_progress",
          localDate: new Date(todayIn(ctx.tz)),
          startedAt: new Date(now - 120000),
          prescription,
        },
      });
      if (mode === "strength")
        await db.sessionExercise.create({
          data: {
            id: randomUUID(),
            userId,
            sessionId: id,
            exerciseId: eid,
            order: 0,
            target: { sets: 1, repsMin: 10 },
          },
        });
      const req = {
        id,
        version: 1,
        count: 0,
        ...(mode === "flow"
          ? {
              index: 1,
              totalMs: 30000,
              results: [{ stepIndex: 0, setIndex: 0, reps: 9, durationSec: null, weightKg: 20 }],
            }
          : { remaining: 30 }),
      };
      const offer = await offerPulse(ctx, req);
      expect(offer.remaining).toBe(1);
      if (mode === "guided") expect((await readHandoff(ctx))?.items[0].seconds).toBe(30);
      const claim = { id: randomUUID(), action: "claim", transfer: offer.transfer };
      await watchHandoff(ctx, claim);
      const recording = {
        ...claim,
        kind,
        start: now - 40000,
        end: now,
        title: "Test",
        mode: "fixed",
        heart: [[1, 105]],
        segments: [{ name: "Test", rest: false, seconds: 30, skipped: false, reps: 10, kg: 25 }],
      };
      expect((await finishHandoff(ctx, recording)).created).toBe(true);
      expect((await finishHandoff(ctx, recording)).created).toBe(false);
      expect(await db.trainingSession.findMany({ where: { userId } })).toMatchObject([
        { id, status: "completed", avgHr: 105 },
      ]);
      expect(await db.exerciseSet.count({ where: { userId } })).toBe(
        mode === "guided" ? 0 : mode === "strength" ? 1 : 2,
      );
      expect((await readHandoff(ctx))?.status).toBe("finished");
    } finally {
      await cleanup();
    }
  },
);
