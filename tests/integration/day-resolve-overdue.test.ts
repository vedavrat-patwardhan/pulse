import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

// `server-only` throws outside the Next server bundle; neutralise it for Node tests.
vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping resolveOverdue tests: DATABASE_URL is not set.");

const DATE = "2026-12-09";

describe.skipIf(!hasDb)("day module: resolveOverdue (catch-up)", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let day: typeof import("@/modules/day");
  let routine: typeof import("@/modules/routine");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  /** Three activities of the day that a catch-up may resolve (upcoming, not background). */
  const pick = async () => {
    const { activities } = await day.getDay(A, DATE);
    const list = activities.filter((a) => a.status === "upcoming" && a.category !== "work").slice(0, 3);
    if (list.length < 3) throw new Error("template day needs at least three resolvable activities");
    return list;
  };
  const fresh = (id: string) => t.db.plannedActivity.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    t = await createTestUsers(2);
    day = await import("@/modules/day");
    routine = await import("@/modules/routine");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    await routine.createDefaultTemplates(A);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("marks some done and some skipped in one go, with one event each", async () => {
    const [x, y, z] = await pick();
    const res = await day.resolveOverdue(A, {
      localDate: DATE,
      items: [
        { id: x.id, baseVersion: x.version, action: "done" },
        { id: y.id, baseVersion: y.version, action: "skip" },
        { id: z.id, baseVersion: z.version, action: "done" },
      ],
    });
    expect(res).toEqual({ done: 2, skipped: 1 });

    const [rx, ry, rz] = await Promise.all([fresh(x.id), fresh(y.id), fresh(z.id)]);
    expect([rx.status, ry.status, rz.status]).toEqual(["completed", "skipped", "completed"]);
    expect(rx.version).toBe(x.version + 1);
    // "done" records the planned duration.
    expect(rx.actualDurationMin).toBe(x.plannedEndMinute - x.plannedStartMinute);
    expect(ry.actualStartAt).toBeNull();

    const events = await t.db.activityEvent.findMany({ where: { userId: A.userId, activityId: { in: [x.id, y.id, z.id] } } });
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.type).sort()).toEqual(["completed", "completed", "skipped"]);
    expect(events.every((e) => (e.payload as { catchUp?: boolean } | null)?.catchUp === true)).toBe(true);
  });

  it("is all-or-nothing: a stale version rolls everything back", async () => {
    const { activities } = await day.getDay(A, DATE);
    const open = activities.filter((a) => a.status === "upcoming" && a.category !== "work");
    expect(open.length).toBeGreaterThanOrEqual(2);
    const [good, stale] = open;
    await expect(
      day.resolveOverdue(A, {
        localDate: DATE,
        items: [
          { id: good.id, baseVersion: good.version, action: "done" },
          { id: stale.id, baseVersion: stale.version + 5, action: "skip" },
        ],
      }),
    ).rejects.toBeInstanceOf(errors.ConflictError);
    expect((await fresh(good.id)).status).toBe("upcoming");
    expect((await fresh(stale.id)).status).toBe("upcoming");
  });

  it("refuses an activity that is already finished", async () => {
    const { activities } = await day.getDay(A, DATE);
    const finished = activities.find((a) => a.status === "completed");
    expect(finished).toBeDefined();
    await expect(
      day.resolveOverdue(A, {
        localDate: DATE,
        items: [{ id: finished!.id, baseVersion: finished!.version, action: "skip" }],
      }),
    ).rejects.toBeInstanceOf(errors.InvalidTransitionError);
  });

  it("rejects an empty list and duplicate ids", async () => {
    await expect(day.resolveOverdue(A, { localDate: DATE, items: [] })).rejects.toThrow();
    const { activities } = await day.getDay(A, DATE);
    const a = activities.find((x) => x.status === "upcoming")!;
    await expect(
      day.resolveOverdue(A, {
        localDate: DATE,
        items: [
          { id: a.id, baseVersion: a.version, action: "done" },
          { id: a.id, baseVersion: a.version, action: "skip" },
        ],
      }),
    ).rejects.toThrow();
  });

  it("does not touch another user's activities, or the wrong day", async () => {
    const { activities } = await day.getDay(A, DATE);
    const a = activities.find((x) => x.status === "upcoming")!;
    await expect(
      day.resolveOverdue(B, { localDate: DATE, items: [{ id: a.id, baseVersion: a.version, action: "skip" }] }),
    ).rejects.toBeInstanceOf(errors.NotFoundError);
    await expect(
      day.resolveOverdue(A, { localDate: "2026-12-10", items: [{ id: a.id, baseVersion: a.version, action: "skip" }] }),
    ).rejects.toBeInstanceOf(errors.NotFoundError);
    expect((await fresh(a.id)).status).toBe("upcoming");
  });
});
