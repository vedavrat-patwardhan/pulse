import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping targets tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("setTargets", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let targets: typeof import("@/modules/targets");
  let errors: typeof import("@/lib/errors");

  beforeAll(async () => {
    t = await createTestUsers(1);
    targets = await import("@/modules/targets");
    errors = await import("@/lib/errors");
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("updates settings, writes one TargetHistory row per date and an audit row", async () => {
    const ctx = t.ctx(t.ids[0]);
    const before = await t.db.userSettings.findUniqueOrThrow({ where: { userId: ctx.userId } });
    const after = await targets.setTargets(ctx, { effectiveFrom: "2026-11-01", baseVersion: before.version, targets: { stepsTarget: 9000, kcalTarget: 2200 } });
    expect(after).toMatchObject({ stepsTarget: 9000, kcalTarget: 2200, version: before.version + 1 });
    await targets.setTargets(ctx, { effectiveFrom: "2026-11-01", baseVersion: after.version, targets: { stepsTarget: 10000 } });
    const rows = await t.db.targetHistory.findMany({ where: { userId: ctx.userId } });
    expect(rows).toHaveLength(1);
    expect((rows[0]!.snapshot as Record<string, unknown>).stepsTarget).toBe(10000);
    expect(await t.db.auditLog.count({ where: { userId: ctx.userId, entity: "user_settings" } })).toBe(2);
  });

  it("rejects stale versions, future dates and inverted ranges", async () => {
    const ctx = t.ctx(t.ids[0]);
    await expect(targets.setTargets(ctx, { effectiveFrom: "2026-11-01", baseVersion: 1, targets: { stepsTarget: 1 } })).rejects.toBeInstanceOf(errors.ConflictError);
    const cur = await t.db.userSettings.findUniqueOrThrow({ where: { userId: ctx.userId } });
    await expect(targets.setTargets(ctx, { effectiveFrom: "2099-01-01", baseVersion: cur.version, targets: {} })).rejects.toBeInstanceOf(errors.InvalidInputError);
    await expect(targets.setTargets(ctx, { effectiveFrom: "2026-11-01", baseVersion: cur.version, targets: { proteinMinG: 200, proteinMaxG: 100 } })).rejects.toBeInstanceOf(errors.InvalidInputError);
  });
});
