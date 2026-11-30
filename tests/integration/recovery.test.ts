import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping recovery tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("recovery module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let rec: typeof import("@/modules/recovery");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
  const pain = (o: Record<string, unknown>) => ({ id: randomUUID(), bodyArea: "calf", side: "right", intensity: 3, type: "ache", ...o }) as never;

  beforeAll(async () => {
    t = await createTestUsers(2);
    rec = await import("@/modules/recovery");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  describe("check-in", () => {
    it("upserts per date, keeps unanswered scales null and audits the edit", async () => {
      const first = await rec.saveCheckIn(A, { localDate: "2026-11-20", energy: 4, mood: 3 });
      expect(first).toMatchObject({ energy: 4, mood: 3, stress: null, average: 3.5, version: 1 });
      const second = await rec.saveCheckIn(A, { localDate: "2026-11-20", energy: 5, stress: 2, notes: "ok" });
      expect(second.id).toBe(first.id);
      expect(second).toMatchObject({ energy: 5, mood: null, stress: 2, version: 2 });
      expect(await t.db.dailyCheckIn.count({ where: { userId: A.userId } })).toBe(1);
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "daily_check_in" } })).toBe(1);
      await expect(rec.saveCheckIn(A, { localDate: "2026-11-20", energy: 1, baseVersion: 1 })).rejects.toBeInstanceOf(errors.ConflictError);
      await expect(rec.saveCheckIn(A, { localDate: "2026-11-21" })).rejects.toBeInstanceOf(errors.InvalidInputError);
    });
    it("returns a range with the rolling trend gated on data", async () => {
      expect((await rec.getCheckIn(A, "2026-11-20"))?.energy).toBe(5);
      expect(await rec.getCheckIn(B, "2026-11-20")).toBeNull();
      const thin = await rec.getRecoveryRange(A, { from: "2026-11-14", to: "2026-11-20" });
      expect(thin.trend.status).toBe("not_enough_data");
      for (const d of ["2026-11-17", "2026-11-18", "2026-11-19"]) await rec.saveCheckIn(A, { localDate: d, energy: 4, stress: 2 });
      const ok = await rec.getRecoveryRange(A, { from: "2026-11-14", to: "2026-11-20" });
      expect(ok.trend.status).toBe("ok");
      expect(ok.days.filter((x) => x.checkIn).length).toBe(4);
    });
  });

  describe("pain", () => {
    it("logs idempotently by client id and lists newest first", async () => {
      const id = randomUUID();
      const a = await rec.logPain(A, pain({ id, occurredAt: daysAgo(6), intensity: 2 }));
      const b = await rec.logPain(A, pain({ id, occurredAt: daysAgo(6), intensity: 2 }));
      expect(b.id).toBe(a.id);
      await rec.logPain(A, pain({ occurredAt: daysAgo(3), intensity: 3 }));
      await rec.logPain(A, pain({ occurredAt: daysAgo(1), intensity: 5, trigger: "run" }));
      const list = await rec.listPain(A);
      expect(list).toHaveLength(3);
      expect(list.map((p) => p.intensity)).toEqual([5, 3, 2]);
    });

    it("derives warnings from real rows (frequent + rising), and resolving clears them", async () => {
      const w = await rec.getPainWarnings(A);
      expect(w.map((x) => x.reason).sort()).toEqual(["frequent", "rising"]);
      expect(w.every((x) => x.area === "calf" && x.side === "right")).toBe(true);
      for (const p of await rec.listPain(A)) await rec.resolvePain(A, { id: p.id });
      expect(await rec.getPainWarnings(A)).toEqual([]);
    });

    it("high intensity / affects movement warn on their own; the run guard picks lower-leg areas", async () => {
      await rec.logPain(A, pain({ bodyArea: "knee", side: "left", intensity: 7, occurredAt: daysAgo(1), affectsMovement: true }));
      await rec.logPain(A, pain({ bodyArea: "neck", side: "na", intensity: 2, occurredAt: daysAgo(1) }));
      const reasons = (await rec.getPainWarnings(A)).filter((x) => x.area === "knee").map((x) => x.reason).sort();
      expect(reasons).toEqual(["affects_movement", "high_intensity"]);
      const guard = await rec.recentPainForRunGuard(A);
      expect(guard.map((g) => g.bodyArea)).toEqual(["knee"]);
    });

    it("updates with a version check and audit, and soft-deletes", async () => {
      const p = await rec.logPain(A, pain({ bodyArea: "hip", occurredAt: daysAgo(2) }));
      const u = await rec.updatePain(A, { ...(pain({ id: p.id, bodyArea: "hip", intensity: 4 }) as object), baseVersion: p.version } as never);
      expect(u.intensity).toBe(4);
      await expect(rec.updatePain(A, { ...(pain({ id: p.id, bodyArea: "hip" }) as object), baseVersion: 1 } as never)).rejects.toBeInstanceOf(errors.ConflictError);
      await rec.deletePain(A, { id: p.id });
      expect((await rec.listPain(A)).some((x) => x.id === p.id)).toBe(false);
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "pain_log", entityId: p.id } })).toBe(2);
    });

    it("is isolated per user and rejects foreign training sessions", async () => {
      expect(await rec.listPain(B)).toEqual([]);
      expect(await rec.getPainWarnings(B)).toEqual([]);
      const mine = (await rec.listPain(A))[0]!;
      await expect(rec.deletePain(B, { id: mine.id })).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(rec.logPain(B, pain({ trainingSessionId: randomUUID() }))).rejects.toBeInstanceOf(errors.InvalidInputError);
    });
  });
});
