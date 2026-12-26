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
