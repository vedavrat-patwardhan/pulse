import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));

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
});
