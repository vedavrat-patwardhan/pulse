import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping sync tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("offline sync (applyOps, conflicts)", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let sync: typeof import("@/modules/sync");
  let day: typeof import("@/modules/day");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  const envelope = (name: import("@/modules/sync").OpName, payload: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
    opId: randomUUID(),
    deviceId: "test-device",
    entity: sync.OP_DEFS[name].entity,
    kind: sync.OP_DEFS[name].kind,
    name,
    payload,
    createdAt: new Date().toISOString(),
    ...over,
  });

  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  /** A planned activity for A today (inserted directly: the plan builder is covered elsewhere). */
  async function makeActivity(userId: string, title: string) {
    const date = new Date(`${today()}T00:00:00.000Z`);
    const plan = await t.db.dailyPlan.upsert({
      where: { userId_localDate: { userId, localDate: date } },
      update: {},
      create: { id: randomUUID(), userId, localDate: date },
    });
    return t.db.plannedActivity.create({
      data: { id: randomUUID(), userId, dailyPlanId: plan.id, title, category: "walk", plannedStartMinute: 600, plannedEndMinute: 630, sortOrder: 0 },
    });
  }

  beforeAll(async () => {
    t = await createTestUsers(2);
    sync = await import("@/modules/sync");
    day = await import("@/modules/day");
    A = t.ctx(t.ids[0]!);
    B = t.ctx(t.ids[1]!);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("replaying the same op twice applies once", async () => {
    const id = randomUUID();
    const op = envelope("water.log", { id, amountMl: 300 });
    const [first] = await sync.applyOps(A, [op]);
    const [second] = await sync.applyOps(A, [op]);
    expect(first).toMatchObject({ status: "applied", entityId: id });
    expect(second).toEqual(first);
    expect(await t.db.waterLog.count({ where: { id } })).toBe(1);
    expect(await t.db.syncMetadata.count({ where: { opId: op.opId } })).toBe(1);
  });

  it("a duplicate opId inside one batch applies once", async () => {
    const id = randomUUID();
    const op = envelope("water.log", { id, amountMl: 200 });
    const results = await sync.applyOps(A, [op, op]);
    expect(results.map((r) => r.status)).toEqual(["applied", "applied"]);
    expect(await t.db.waterLog.count({ where: { id } })).toBe(1);
  });

  it("applies independent ops in the given order, whatever order they were created", async () => {
    const [x, y] = [randomUUID(), randomUUID()];
    // Delivered newest-first: each op is independent, so both apply.
    const late = envelope("water.log", { id: x, amountMl: 100 }, { createdAt: new Date(Date.now() + 5_000).toISOString() });
    const early = envelope("water.log", { id: y, amountMl: 150 }, { createdAt: new Date(Date.now() - 5_000).toISOString() });
    const results = await sync.applyOps(A, [late, early]);
    expect(results.map((r) => r.opId)).toEqual([late.opId, early.opId]);
    expect(results.every((r) => r.status === "applied")).toBe(true);
    expect(await t.db.waterLog.count({ where: { id: { in: [x, y] }, userId: A.userId } })).toBe(2);
  });

  it("a stale baseVersion records a conflict with the server snapshot and does not overwrite", async () => {
    const act = await makeActivity(A.userId, "Stretch");
    await day.startActivity(A, { id: act.id, baseVersion: act.version }); // server moves to version 2
    const op = envelope("activity.skip", { id: act.id, baseVersion: act.version }, { baseVersion: act.version });
    const [r] = await sync.applyOps(A, [op]);
    expect(r).toMatchObject({ status: "conflict", conflictId: op.opId });
    const row = await t.db.plannedActivity.findUniqueOrThrow({ where: { id: act.id } });
    expect(row.status).toBe("in_progress"); // untouched
    const conflict = await t.db.syncConflict.findUniqueOrThrow({ where: { id: op.opId } });
    expect(conflict).toMatchObject({ entity: "PlannedActivity", entityId: act.id, resolvedAt: null });
    expect(conflict.serverSnapshot).toMatchObject({ id: act.id, status: "in_progress", title: "Stretch" });
    expect(conflict.clientPayload).toMatchObject({ name: "activity.skip" });
    expect((await t.db.syncMetadata.findUniqueOrThrow({ where: { opId: op.opId } })).resultStatus).toBe("conflict");
    // Replay returns the stored conflict and records nothing new.
    expect((await sync.applyOps(A, [op]))[0]).toEqual(r);
    expect(await t.db.syncConflict.count({ where: { id: op.opId } })).toBe(1);
    const listed = await sync.listConflicts(A);
    expect(listed.find((c) => c.id === op.opId)).toMatchObject({ name: "activity.skip", entityId: act.id });
    expect((await sync.listConflicts(B)).some((c) => c.id === op.opId)).toBe(false);
  });

  it("resolveConflict keep-saved closes it without touching the row", async () => {
    const act = await makeActivity(A.userId, "Walk");
    await day.startActivity(A, { id: act.id, baseVersion: act.version });
    const op = envelope("activity.skip", { id: act.id, baseVersion: act.version }, { baseVersion: act.version });
    await sync.applyOps(A, [op]);
    await expect(sync.resolveConflict(B, { id: op.opId, choice: "server" })).rejects.toBeInstanceOf((await import("@/lib/errors")).NotFoundError);
    expect(await sync.resolveConflict(A, { id: op.opId, choice: "server" })).toMatchObject({ resolution: "kept_server" });
    expect((await t.db.plannedActivity.findUniqueOrThrow({ where: { id: act.id } })).status).toBe("in_progress");
    const c = await t.db.syncConflict.findUniqueOrThrow({ where: { id: op.opId } });
    expect(c.resolvedAt).not.toBeNull();
    expect(c.resolution).toBe("kept_server");
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "sync_conflict", entityId: op.opId, action: "conflict_resolved" } })).toBe(1);
    await expect(sync.resolveConflict(A, { id: op.opId, choice: "server" })).rejects.toThrow(); // already resolved
  });

  it("resolveConflict keep-mine re-applies against the current version", async () => {
    const act = await makeActivity(A.userId, "Read");
    await day.startActivity(A, { id: act.id, baseVersion: act.version });
    const op = envelope("activity.skip", { id: act.id, baseVersion: act.version }, { baseVersion: act.version });
    await sync.applyOps(A, [op]);
    expect(await sync.resolveConflict(A, { id: op.opId, choice: "client" })).toMatchObject({ resolution: "kept_client" });
    const row = await t.db.plannedActivity.findUniqueOrThrow({ where: { id: act.id } });
    expect(row.status).toBe("skipped");
    expect(row.version).toBe(act.version + 2);
    const c = await t.db.syncConflict.findUniqueOrThrow({ where: { id: op.opId } });
    expect(c.resolution).toBe("kept_client");
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "sync_conflict", entityId: op.opId } })).toBe(1);
    expect((await sync.listConflicts(A)).some((x) => x.id === op.opId)).toBe(false);
  });

  it("rejected ops are recorded and never re-applied", async () => {
    const bad = envelope("water.log", { id: randomUUID(), amountMl: -5 });
    const [r] = await sync.applyOps(A, [bad]);
    expect(r).toMatchObject({ status: "rejected" });
    expect((await t.db.syncMetadata.findUniqueOrThrow({ where: { opId: bad.opId } })).resultStatus).toBe("rejected");
    expect(await t.db.waterLog.count({ where: { userId: A.userId, amountMl: -5 } })).toBe(0);
    // Replaying gives the same verdict without running the use case again.
    expect((await sync.applyOps(A, [bad]))[0]).toMatchObject({ status: "rejected" });

    const unknown = envelope("water.log", { id: randomUUID(), amountMl: 100 }, { name: "nothing.here" });
    expect((await sync.applyOps(A, [unknown]))[0]).toMatchObject({ status: "rejected" });
    // Not found (undo of something that never existed) is a rejection too, and the next op still runs.
    const missing = envelope("water.undo", { id: randomUUID() });
    const ok = envelope("water.log", { id: randomUUID(), amountMl: 120 });
    const results = await sync.applyOps(A, [missing, ok]);
    expect(results.map((x) => x.status)).toEqual(["rejected", "applied"]);
  });

  it("is isolated per user: an op on another user's entity is rejected and changes nothing", async () => {
    const id = randomUUID();
    await sync.applyOps(A, [envelope("water.log", { id, amountMl: 250 })]);
    const op = envelope("water.undo", { id });
    const [r] = await sync.applyOps(B, [op]);
    expect(r).toMatchObject({ status: "rejected" });
    expect((await t.db.waterLog.findUniqueOrThrow({ where: { id } })).deletedAt).toBeNull();

    const act = await makeActivity(A.userId, "Mine");
    const steal = envelope("activity.skip", { id: act.id, baseVersion: act.version }, { baseVersion: act.version });
    expect((await sync.applyOps(B, [steal]))[0]).toMatchObject({ status: "rejected" });
    expect((await t.db.plannedActivity.findUniqueOrThrow({ where: { id: act.id } })).status).toBe("upcoming");

    // B can't read A's op results by replaying A's opId.
    const replay = await sync.applyOps(B, [envelope("water.log", { id: randomUUID(), amountMl: 100 }, { opId: op.opId })]);
    expect(replay[0]).toMatchObject({ status: "rejected" });
  });

  it("applies the supported log ops end to end", async () => {
    const results = await sync.applyOps(A, [
      envelope("steps.upsert", { localDate: today(), steps: 4321, source: "manual" }),
      envelope("checkIn.save", { localDate: today(), energy: 4, mood: 3 }),
      envelope("metric.add", { id: randomUUID(), type: "weight", value: 70.5, unit: "kg", measuredAt: new Date().toISOString() }),
    ]);
    expect(results.map((r) => r.status)).toEqual(["applied", "applied", "applied"]);
    expect(await t.db.stepLog.count({ where: { userId: A.userId, steps: 4321 } })).toBe(1);
  });
});
