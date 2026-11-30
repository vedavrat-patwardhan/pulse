import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";
import { SEED_DATE, seedUser } from "./export-api-seed";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping export tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("data export", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let exp: typeof import("@/modules/export");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  let seedA: Awaited<ReturnType<typeof seedUser>>;
  let seedB: Awaited<ReturnType<typeof seedUser>>;

  const read = async (input: Parameters<typeof import("@/modules/export").buildExport>[1], ctx = A) => {
    const r = await exp.buildExport(ctx, input);
    const bytes = Buffer.from(await new Response(r.stream).arrayBuffer());
    // Buffer#toString keeps a leading BOM, unlike Response#text.
    return { ...r, bytes, text: bytes.toString("utf8") };
  };

  beforeAll(async () => {
    t = await createTestUsers(2);
    exp = await import("@/modules/export");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    seedA = await seedUser(t.db, A.userId, "alpha");
    seedB = await seedUser(t.db, B.userId, "beta");
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("writes one JSON document with the envelope and a table per module table", async () => {
    const r = await read({ modules: ["water", "sleep"], format: "json" });
    expect(r.contentType).toContain("application/json");
    expect(r.filename).toBe("pulse-selection-all.json");
    const doc = JSON.parse(r.text);
    expect(doc).toMatchObject({ app: "PULSE", schemaVersion: 1, timezone: "Asia/Kolkata", range: { from: null, to: null } });
    expect(Number.isNaN(Date.parse(doc.exportedAt))).toBe(false);
    expect(doc.units.weight).toBe("kg");
    expect(Object.keys(doc.data)).toEqual(["water", "sleep"]);
    expect(Object.keys(doc.data.water)).toEqual(["water_logs"]);
  });

  it("exports only the caller's rows, for every module, in a full export", async () => {
    const full = await read({ modules: [...exp.EXPORT_MODULES], format: "json" });
    const doc = JSON.parse(full.text);
    expect(Object.keys(doc.data)).toEqual([...exp.EXPORT_MODULES]);
    for (const id of seedB.all) expect(full.text, `B's row ${id} leaked`).not.toContain(id);
    expect(full.text).not.toContain(B.userId);
    expect(full.text).not.toContain("beta");
    // Her own rows are all there, ids preserved.
    const expected: Record<string, string> = {
      water_logs: "water", sleep_logs: "sleep", daily_check_ins: "checkins", step_logs: "steps", pain_logs: "pain",
      health_metrics: "metrics", body_measurements: "measurements", meals: "nutrition", meal_entries: "nutrition",
      daily_plans: "plan", planned_activities: "plan", custom_exercises: "training", training_sessions: "training",
      session_exercises: "training", exercise_sets: "training", personal_records: "training", routine_templates: "routines",
    };
    for (const [table, module] of Object.entries(expected)) {
      const rows = doc.data[module][table] as { id: string }[];
      expect(rows.map((r) => r.id), `${module}.${table}`).toContain(seedA.ids[table]);
    }
  });

  it("holds every module to the caller on its own, too", async () => {
    for (const m of exp.EXPORT_MODULES) {
      const r = await read({ modules: [m], format: "json" });
      for (const id of seedB.all) expect(r.text, `${m} leaked ${id}`).not.toContain(id);
      expect(r.text, m).not.toContain(B.userId);
    }
  });

  it("leaves out soft-deleted rows and honours the range", async () => {
    const all = JSON.parse((await read({ modules: ["water"], format: "json" })).text).data.water.water_logs as { id: string }[];
    expect(all.map((r) => r.id).sort()).toEqual([seedA.ids.water_logs, seedA.ids.water_logs_outside].sort());

    const ranged = await read({ modules: ["water"], from: SEED_DATE, to: SEED_DATE, format: "json" });
    expect(ranged.filename).toBe(`pulse-water-${SEED_DATE}-${SEED_DATE}.json`);
    const doc = JSON.parse(ranged.text);
    expect(doc.range).toEqual({ from: SEED_DATE, to: SEED_DATE });
    expect(doc.data.water.water_logs.map((r: { id: string }) => r.id)).toEqual([seedA.ids.water_logs]);
  });

  it("narrows child tables by their parent's date and writes ISO UTC plus local_date", async () => {
    // The weight was taken at 01:30 on the 11th local time, so the range is by local day: ask for both days.
    const inRange = JSON.parse((await read({ modules: ["training", "metrics"], from: SEED_DATE, to: "2026-11-11", format: "json" })).text);
    expect(inRange.data.training.exercise_sets.map((r: { id: string }) => r.id)).toEqual([seedA.ids.exercise_sets]);
    const [metric] = inRange.data.metrics.health_metrics;
    expect(metric).toMatchObject({ id: seedA.ids.health_metrics, measured_at: `${SEED_DATE}T20:00:00.000Z`, local_date: "2026-11-11", unit: "kg" });

    const outside = JSON.parse((await read({ modules: ["training"], from: "2026-01-01", to: "2026-01-31", format: "json" })).text);
    expect(outside.data.training.exercise_sets).toEqual([]);
    expect(outside.data.training.training_sessions).toEqual([]);
    // Definitions are exported whatever the range.
    expect(outside.data.training.custom_exercises.map((r: { id: string }) => r.id)).toContain(seedA.ids.custom_exercises);
  });

  it("writes CSV with a BOM, a header row, RFC 4180 escaping and local_date", async () => {
    const r = await read({ modules: ["metrics"], format: "csv" });
    expect(r.contentType).toContain("text/csv");
    expect(r.filename).toBe("pulse-health_metrics-all.csv");
    expect([...r.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const [header, ...rest] = r.text.slice(1).split("\r\n");
    expect(header!.split(",")).toEqual(expect.arrayContaining(["id", "type", "value", "unit", "measured_at", "local_date"]));
    expect(header).not.toContain("user_id");
    expect(r.text).toContain(`"felt ""great"", really alpha\nsecond line"`);
    expect(r.text).toContain("2026-11-11");
    expect(rest.join("")).not.toContain("beta");
  });

  it("needs a table for CSV of a module with several, and refuses several modules", async () => {
    await expect(exp.buildExport(A, { modules: ["training"], format: "csv" })).rejects.toThrow();
    await expect(exp.buildExport(A, { modules: ["water", "sleep"], format: "csv" })).rejects.toThrow();
    const r = await read({ modules: ["training"], format: "csv", table: "exercise_sets" });
    expect(r.text).toContain(seedA.ids.exercise_sets);
    expect(r.text).not.toContain(seedB.ids.exercise_sets);
  });

  it("returns a stream, so large exports are not built in memory", async () => {
    const r = await exp.buildExport(A, { modules: ["water"], format: "json" });
    expect(r.stream).toBeInstanceOf(ReadableStream);
    await r.stream.cancel();
  });

  it("writes an audit entry per download", async () => {
    const before = await t.db.auditLog.count({ where: { userId: A.userId, entity: "export" } });
    await read({ modules: ["steps"], format: "json" });
    const rows = await t.db.auditLog.findMany({ where: { userId: A.userId, entity: "export" }, orderBy: { at: "desc" } });
    expect(rows.length).toBe(before + 1);
    expect(rows[0]).toMatchObject({ action: "create", actor: "user", after: { format: "json", modules: ["steps"] } });
    expect(await t.db.auditLog.count({ where: { userId: B.userId, entity: "export" } })).toBe(0);
  });
});
