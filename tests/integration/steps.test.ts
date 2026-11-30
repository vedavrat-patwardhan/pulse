import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping steps tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("steps module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let steps: typeof import("@/modules/steps");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    steps = await import("@/modules/steps");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    await t.db.userSettings.update({ where: { userId: A.userId }, data: { stepsTarget: 8000 } });
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("upserts per date and source, with gaps as null", async () => {
    await steps.upsertSteps(A, { localDate: "2026-11-10", steps: 6000 });
    const again = await steps.upsertSteps(A, { localDate: "2026-11-10", steps: 9000 });
    expect(again.steps).toBe(9000);
    await steps.upsertSteps(A, { localDate: "2026-11-12", steps: 7000 });
    expect(await t.db.stepLog.count({ where: { userId: A.userId } })).toBe(2);
    const r = await steps.getStepsRange(A, { from: "2026-11-10", to: "2026-11-13" });
    expect(r.days.map((d) => d.steps)).toEqual([9000, null, 7000, null]);
    expect(r.stats).toEqual({ daysLogged: 2, avg: 8000, daysAtTarget: 1 });
    expect(r.target).toBe(8000);
  });

  it("prefers a device source over manual", async () => {
    await steps.upsertSteps(A, { localDate: "2026-11-12", steps: 7400, source: "device:watch" });
    const r = await steps.getStepsRange(A, { from: "2026-11-12", to: "2026-11-12" });
    expect(r.days[0]).toMatchObject({ steps: 7400, source: "device:watch" });
  });

  it("rejects stale versions and future dates; is isolated", async () => {
    await expect(steps.upsertSteps(A, { localDate: "2026-11-10", steps: 1, baseVersion: 1 })).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(steps.upsertSteps(A, { localDate: "2099-01-01", steps: 1 })).rejects.toBeInstanceOf(errors.InvalidInputError);
    expect((await steps.getStepsRange(B, { from: "2026-11-10", to: "2026-11-13" })).stats.daysLogged).toBe(0);
    await expect(steps.deleteSteps(B, { localDate: "2026-11-10" })).rejects.toBeInstanceOf(errors.NotFoundError);
  });
});
