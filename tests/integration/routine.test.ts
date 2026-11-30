import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

// `server-only` throws outside the Next server bundle; neutralise it for Node tests.
vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping routine tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("routine module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let r: typeof import("@/modules/routine");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    r = await import("@/modules/routine");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("createDefaultTemplates is idempotent, including concurrent calls", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => r.createDefaultTemplates(A)));
    expect(results.filter((x) => x.created)).toHaveLength(1);
    await r.createDefaultTemplates(A);
    const templates = await r.listTemplates(A);
    expect(templates.map((x) => x.name).sort()).toEqual(["Gym day", "Rest day", "Run day", "Yoga & recovery day"]);
  });

  it("getTemplate returns items sorted by startMinute, sortOrder", async () => {
    const gym = (await r.listTemplates(A)).find((x) => x.name === "Gym day")!;
    const full = await r.getTemplate(A, gym.id);
    const starts = full.items.map((i) => i.startMinute);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(full.items.some((i) => i.category === "gym")).toBe(true);
  });

  it("template CRUD with optimistic concurrency", async () => {
    const tpl = await r.createTemplate(A, { name: "Weekend", recurrence: { type: "weekly", days: [0, 6] }, priority: 1 });
    expect(tpl.version).toBe(1);
    const updated = await r.updateTemplate(A, { id: tpl.id, baseVersion: 1, patch: { name: "Weekend v2", active: false } });
    expect(updated).toMatchObject({ name: "Weekend v2", active: false, version: 2 });
    await expect(
      r.updateTemplate(A, { id: tpl.id, baseVersion: 1, patch: { name: "stale" } }),
    ).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(
      r.updateTemplate(A, { id: tpl.id, baseVersion: 2, patch: { recurrence: { type: "weekly", days: [9] } as never } }),
    ).rejects.toThrow();

    await r.deleteTemplate(A, { id: tpl.id, baseVersion: 2 });
    await expect(r.getTemplate(A, tpl.id)).rejects.toBeInstanceOf(errors.NotFoundError);
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entityId: tpl.id } })).toBe(2);
  });

  it("items: create, update (versioned), reorder, soft delete", async () => {
    const tpl = await r.createTemplate(A, { name: "Items", recurrence: { type: "daily" }, active: false });
    const base = { title: "One", category: "walk" as const, startMinute: 600, durationMin: 15 };
    const one = await r.upsertRoutineItem(A, { templateId: tpl.id, item: base });
    const two = await r.upsertRoutineItem(A, { templateId: tpl.id, item: { ...base, title: "Two", startMinute: 700 } });
    expect(two.sortOrder).toBe(one.sortOrder + 1);

    const edited = await r.upsertRoutineItem(A, {
      templateId: tpl.id,
      item: { ...base, id: one.id, baseVersion: one.version, title: "One edited" },
    });
    expect(edited).toMatchObject({ title: "One edited", version: one.version + 1 });
    await expect(
      r.upsertRoutineItem(A, { templateId: tpl.id, item: { ...base, id: one.id, baseVersion: one.version } }),
    ).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(
      r.upsertRoutineItem(A, { templateId: tpl.id, item: { ...base, id: one.id } }),
    ).rejects.toThrow();

    await expect(r.reorderRoutineItems(A, { templateId: tpl.id, orderedIds: [two.id] })).rejects.toBeInstanceOf(
      errors.InvalidInputError,
    );
    await r.reorderRoutineItems(A, { templateId: tpl.id, orderedIds: [two.id, one.id] });
    const rows = await t.db.routineItem.findMany({ where: { templateId: tpl.id }, orderBy: { sortOrder: "asc" } });
    expect(rows.map((x) => x.id)).toEqual([two.id, one.id]);

    const cur = await t.db.routineItem.findUniqueOrThrow({ where: { id: two.id } });
    await r.deleteRoutineItem(A, { id: two.id, baseVersion: cur.version });
    expect((await r.getTemplate(A, tpl.id)).items.map((x) => x.id)).toEqual([one.id]);
  });

  it("duplicateTemplate copies the items into an inactive template", async () => {
    const gym = (await r.listTemplates(A)).find((x) => x.name === "Gym day")!;
    const copy = await r.duplicateTemplate(A, { id: gym.id });
    expect(copy.id).not.toBe(gym.id);
    expect(copy.active).toBe(false);
    expect(copy.items).toHaveLength(gym.items.length);
    expect(copy.items.map((i) => i.id)).not.toContain(gym.items[0].id);
  });

  it("is isolated: user B cannot read or change user A's templates and items", async () => {
    const aTpl = (await r.listTemplates(A))[0];
    expect(await r.listTemplates(B)).toEqual([]);
    await expect(r.getTemplate(B, aTpl.id)).rejects.toBeInstanceOf(errors.NotFoundError);
    await expect(
      r.updateTemplate(B, { id: aTpl.id, baseVersion: aTpl.version, patch: { name: "hijack" } }),
    ).rejects.toBeInstanceOf(errors.NotFoundError);
    await expect(r.deleteTemplate(B, { id: aTpl.id, baseVersion: aTpl.version })).rejects.toBeInstanceOf(
      errors.NotFoundError,
    );
    await expect(r.duplicateTemplate(B, { id: aTpl.id })).rejects.toBeInstanceOf(errors.NotFoundError);
    const item = aTpl.items[0];
    await expect(r.deleteRoutineItem(B, { id: item.id, baseVersion: item.version })).rejects.toBeInstanceOf(
      errors.NotFoundError,
    );
    await expect(
      r.upsertRoutineItem(B, {
        templateId: aTpl.id,
        item: { title: "x", category: "walk", startMinute: 1, durationMin: 5 },
      }),
    ).rejects.toBeInstanceOf(errors.NotFoundError);
    expect((await t.db.routineTemplate.findUniqueOrThrow({ where: { id: aTpl.id } })).name).toBe(aTpl.name);
  });
});
