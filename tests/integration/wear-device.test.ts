import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));

describe.skipIf(!hasDb)("Wear OS connections", () => {
  let fixtures: Awaited<ReturnType<typeof createTestUsers>>;

  beforeAll(async () => {
    fixtures = await createTestUsers(2);
  });
  afterAll(async () => {
    await fixtures?.cleanup();
  });

  it("exchanges a code once for a revocable, limited credential and only downloads the owner's data", async () => {
    const [{ issuePairingCode, redeemPairingCode, pairingSchema, getWatchWorkouts, verifyOwnWatch, listWatches },
      { authenticate }, { hasScope }, { revokeToken }, { saveWorkoutFlow }, { createRule }, { getAndroidReminderSettings }] = await Promise.all([
      import("@/modules/wear/device"),
      import("@/modules/api-access/application/authenticate"),
      import("@/modules/api-access/domain/scopes"),
      import("@/modules/api-access/application/tokens"),
      import("@/modules/training/application/coach"),
      import("@/modules/notifications/application/rules"),
      import("@/modules/notifications/application/android-settings"),
    ]);
    const owner = fixtures.ctx(fixtures.ids[0]!);
    const other = fixtures.ctx(fixtures.ids[1]!);
    const create = (name: string) => ({ name, kind: "breathwork", steps: [{ name: "Gentle breathing", durationSec: 60 }] });
    await saveWorkoutFlow(owner, create("My morning workout"));
    await saveWorkoutFlow(other, create("Another person's workout"));
    await createRule(owner, { kind: "water", enabled: true, schedule: { type: "fixed", minute: 540 }, respectQuietHours: true });
    await createRule(other, { kind: "movement", enabled: true, schedule: { type: "fixed", minute: 720 }, respectQuietHours: false });
    const issued = await issuePairingCode(owner);
    const { code } = pairingSchema.parse({ code: issued.code.toLowerCase() });
    const [a, b] = await Promise.all([redeemPairingCode(code), redeemPairingCode(code)]);
    expect([a, b].filter(Boolean)).toHaveLength(1);

    const credential = (a ?? b)!;
    const req = new Request("https://pulse.example.test/api/v1/wear/workouts", { headers: { Authorization: `Bearer ${credential.token}` } });
    const authorized = await authenticate(req);
    expect(authorized.ok).toBe(true);
    if (!authorized.ok) throw new Error("Expected a device credential");
    expect(authorized.token.ctx.userId).toBe(owner.userId);
    expect(hasScope(authorized.token.scopes, "wear:record")).toBe(true);
    expect(hasScope(authorized.token.scopes, "wear:workout")).toBe(true);
    expect(hasScope(authorized.token.scopes, "wear:reminders")).toBe(true);
    expect(hasScope(authorized.token.scopes, "read:training")).toBe(false);
    expect((await getWatchWorkouts(authorized.token.ctx)).workouts.map((w) => w.title)).toEqual(["My morning workout"]);
    expect((await getAndroidReminderSettings(authorized.token.ctx)).rules).toEqual([
      { kind: "water", from: 540, until: 540, every: 1440, days: 127, respectQuietHours: true, snoozedUntil: 0 },
    ]);
    await expect(verifyOwnWatch(other, authorized.token.id)).rejects.toThrow("Watch");
    expect(await listWatches(owner)).toHaveLength(1);
    await revokeToken(owner, { id: await verifyOwnWatch(owner, authorized.token.id) });
    expect((await authenticate(req)).ok).toBe(false);
  });

  it("imports once, checks pairing and keeps sensor traces out of Tempo", async () => {
    const { issuePairingCode, pairingSchema, redeemPairingCode, getWatchWorkouts } = await import("@/modules/wear/device");
    const { watchHistory, tempoWatchContext } = await import("@/modules/wear/sessions");
    const { getCoachContext, saveCoachProgramme } = await import("@/modules/training/application/coach");
    const { POST } = await import("@/app/api/v1/wear/sessions/route");
    const { todayIn } = await import("@/lib/time");
    const owner = fixtures.ctx(fixtures.ids[0]!);
    const other = fixtures.ctx(fixtures.ids[1]!);
    const day = todayIn(owner.tz);
    const exercise = await fixtures.db.exercise.create({ data: {
      userId: owner.userId, name: "Watch set", kind: "strength", loadType: "weight", primaryMuscles: [], secondaryMuscles: [],
    } });
    await saveCoachProgramme(owner, { startDate: day, activePlanId: null, programme: {
      name: "Today", rationale: "", days: [{ dayOffset: 0, flow: { kind: "gym", name: "Gym",
        steps: [{ name: exercise.name, exerciseId: exercise.id, sets: 2, reps: 8, restSec: 30 }] } }],
    } });
    const { getDay } = await import("@/modules/day/application/plan");
    const daily = await getDay(owner, day);
    const activityId = randomUUID();
    await fixtures.db.plannedActivity.create({ data: {
      userId: owner.userId, dailyPlanId: daily.plan.id, id: activityId, title: "Gym", category: "gym",
      plannedStartMinute: 360, plannedEndMinute: 420, sortOrder: 0,
    } });
    const plan = (await getWatchWorkouts(owner)).workouts[0]!;
    expect(plan).toMatchObject({ activityId, activityVersion: 1 });
    expect(plan.steps.map(s => s.rest)).toEqual([false, true, false]);
    const pair = await issuePairingCode(owner);
    const device = (await redeemPairingCode(pairingSchema.parse(pair).code))!;
    const end = Date.now();
    const recording = {
      owner: device.owner, activityId, activityVersion: 1, id: randomUUID(), templateId: plan.id, title: plan.title, kind: "gym",
      mode: "manual", start: end - 72000, end, steps: 76, kcal: 12.4, heart: [[2, 100], [10, 138]],
      segments: [
        { name: exercise.name, exerciseId: exercise.id, reps: 7, kg: 7.5, seconds: 24, rest: false, skipped: false },
        { name: "Rest", seconds: 42, rest: true, skipped: false },
        { name: exercise.name, seconds: 0, rest: false, skipped: true },
      ],
    };
    const send = (body: unknown) => POST(new Request("https://pulse.example.test/api/v1/wear/sessions", {
      method: "POST", headers: { Authorization: "Bearer " + device.token }, body: JSON.stringify(body),
    }));
    expect((await send({ ...recording, owner: "other" })).status).toBe(400);
    expect((await send({ ...recording, heart: [[5, 0]] })).status).toBe(400);
    const results = await Promise.all([send(recording), send(recording)]);
    expect((await Promise.all(results.map(r => r.json()))).map(r => r.created).sort()).toEqual([false, true]);
    expect((await getDay(owner, day)).activities.find(a => a.id === activityId)).toMatchObject({
      trainingSessionId: recording.id, status: "completed", version: 2,
    });
    expect(await watchHistory(other)).toEqual([]);
    expect(await watchHistory(owner)).toHaveLength(1);
    const [summary] = await tempoWatchContext(owner);
    expect(summary).toMatchObject({ avgHr: 119, maxHr: 138, restSec: 42, steps: 76, skipped: 1 });
    expect(summary).not.toHaveProperty("heart");
    const [training] = (await getCoachContext(owner)).recentTraining;
    expect(training?.exercises[0]?.sets).toMatchObject([{ reps: 7, weightKg: 7.5 }]);
    expect(training?.watch?.maxHr).toBe(138);
    await fixtures.db.apiToken.updateMany({ where: { userId: owner.userId }, data: { scopes: ["wear:workout"] } });
    expect((await send(recording)).status).toBe(403);
  });
});
