import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping sleep tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("sleep module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let sleep: typeof import("@/modules/sleep");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    sleep = await import("@/modules/sleep");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("upserts one night per wake date and derives duration across midnight", async () => {
    const first = await sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-20", bedtime: "23:00", onset: "23:30", wake: "06:30", quality: 4 });
    expect(first.durationMin).toBe(7 * 60);
    expect(first.bedtimeMinute).toBe(23 * 60);
    expect(first.wakeMinute).toBe(6 * 60 + 30);
    expect(first.bedtimeAt).toBe("2026-11-19T17:30:00.000Z"); // 23:00 IST on the 19th

    const second = await sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-20", bedtime: "22:30", wake: "06:30", baseVersion: first.version });
    expect(second.id).toBe(first.id);
    expect(second.durationMin).toBe(8 * 60);
    expect(second.version).toBe(first.version + 1);
    expect(await t.db.sleepLog.count({ where: { userId: A.userId } })).toBe(1);
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "sleep_log", action: "update" } })).toBe(1);
  });

  it("rejects stale versions and impossible times", async () => {
    await expect(
      sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-20", bedtime: "22:30", wake: "06:00", baseVersion: 1 }),
    ).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(
      sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-21", bedtime: "23:00", onset: "07:00", wake: "06:00" }),
    ).rejects.toBeInstanceOf(errors.InvalidInputError);
    await expect(sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2099-01-01", bedtime: "23:00", wake: "06:00" })).rejects.toBeInstanceOf(
      errors.InvalidInputError,
    );
  });

  it("returns a range with nulls for missing nights and stats that ignore them", async () => {
    await sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-22", bedtime: "23:00", wake: "06:00" });
    await sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-23", bedtime: "23:10", wake: "06:05" });
    const r = await sleep.getSleepRange(A, { from: "2026-11-20", to: "2026-11-24" });
    expect(r.days.map((d) => d.night !== null)).toEqual([true, false, true, true, false]);
    expect(r.stats.nights).toBe(3);
    expect(r.stats.avgDurationMin).toBe(Math.round((480 + 420 + 415) / 3));
    expect(r.stats.consistency.n).toBe(3);
    expect(r.stats.consistency.bedtimeSdMin).not.toBeNull();
  });

  it("soft-deletes with an audit row, and a deleted night can be re-logged", async () => {
    const n = await sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-25", bedtime: "23:00", wake: "06:00" });
    await sleep.deleteSleepLog(A, { id: n.id });
    expect((await sleep.getSleepRange(A, { from: "2026-11-25", to: "2026-11-25" })).days[0]!.night).toBeNull();
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entityId: n.id, action: "delete" } })).toBe(1);
    const again = await sleep.upsertSleepLog(A, { id: randomUUID(), wakeDate: "2026-11-25", bedtime: "22:00", wake: "06:00" });
    expect(again.id).toBe(n.id);
  });

  it("is isolated per user", async () => {
    const r = await sleep.getSleepRange(B, { from: "2026-11-01", to: "2026-11-30" });
    expect(r.stats.nights).toBe(0);
    const other = await sleep.getSleepRange(A, { from: "2026-11-20", to: "2026-11-20" });
    await expect(sleep.deleteSleepLog(B, { id: other.days[0]!.night!.id })).rejects.toBeInstanceOf(errors.NotFoundError);
  });
});
