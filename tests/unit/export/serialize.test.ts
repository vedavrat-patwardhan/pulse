import { describe, expect, it } from "vitest";
import { EXPORT_TABLES, findTable } from "@/modules/export/domain/registry";
import { columnsOf, serializeRow, toSnake } from "@/modules/export/domain/serialize";
import { buildWhere } from "@/modules/export/domain/where";
import { envelopeHead } from "@/modules/export/domain/envelope";

const table = (name: string) => {
  const t = findTable(name);
  if (!t) throw new Error(`no table ${name}`);
  return t;
};

describe("toSnake", () => {
  it("converts camelCase", () => {
    expect(toSnake("plannedStartMinute")).toBe("planned_start_minute");
    expect(toSnake("id")).toBe("id");
  });
});

describe("columnsOf", () => {
  it("drops the owner and the soft-delete marker, keeps ids and foreign ids", () => {
    const cols = columnsOf(table("meal_entries"), ["id", "userId", "mealId", "foodId", "loggedAt", "deletedAt"]);
    expect(cols.map((c) => c.key)).toEqual(["id", "meal_id", "food_id", "logged_at", "local_date"]);
  });

  it("does not duplicate local_date when the table already has it", () => {
    const cols = columnsOf(table("meals"), ["id", "localDate", "type"]);
    expect(cols.map((c) => c.key)).toEqual(["id", "local_date", "type"]);
  });

  it("adds local_date for a differently named date column", () => {
    const cols = columnsOf(table("sleep_logs"), ["id", "wakeDate"]);
    expect(cols.map((c) => c.key)).toEqual(["id", "wake_date", "local_date"]);
  });
});

describe("serializeRow", () => {
  it("writes instants as ISO UTC, date columns as YYYY-MM-DD, and derives local_date in the user's timezone", () => {
    const t = table("meal_entries");
    const cols = columnsOf(t, ["id", "loggedAt", "grams", "foodId"]);
    // 2026-11-29 20:30 UTC is already 30 November in Kolkata.
    const out = serializeRow(t, cols, { id: "a", loggedAt: new Date("2026-11-29T20:30:00.000Z"), grams: null, foodId: "f" }, "Asia/Kolkata");
    expect(out).toEqual({ id: "a", logged_at: "2026-11-29T20:30:00.000Z", grams: null, food_id: "f", local_date: "2026-11-30" });
  });

  it("keeps @db.Date values as plain dates", () => {
    const t = table("sleep_logs");
    const cols = columnsOf(t, ["wakeDate", "bedtimeAt"]);
    const out = serializeRow(t, cols, { wakeDate: new Date("2026-11-30T00:00:00.000Z"), bedtimeAt: new Date("2026-11-29T17:00:00.000Z") }, "Asia/Kolkata");
    expect(out.wake_date).toBe("2026-11-30");
    expect(out.local_date).toBe("2026-11-30");
    expect(out.bedtime_at).toBe("2026-11-29T17:00:00.000Z");
  });

  it("leaves json columns as objects and missing values as null", () => {
    const t = table("routine_templates");
    const cols = columnsOf(t, ["recurrence", "notes"]);
    expect(serializeRow(t, cols, { recurrence: { type: "daily" } }, "UTC")).toEqual({ recurrence: { type: "daily" }, notes: null });
  });
});

describe("buildWhere", () => {
  it("always scopes to the user and skips soft-deleted rows", () => {
    expect(buildWhere(table("routine_templates"), "u1", {}, "UTC", true)).toEqual({ userId: "u1", deletedAt: null });
  });

  it("scopes the profile by id", () => {
    expect(buildWhere(table("profile"), "u1", {}, "UTC", false)).toEqual({ id: "u1" });
  });

  it("filters date columns by local date, inclusive", () => {
    const w = buildWhere(table("meals"), "u1", { from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata", true);
    expect(w.localDate).toEqual({ gte: new Date("2026-11-01T00:00:00.000Z"), lte: new Date("2026-11-30T00:00:00.000Z") });
  });

  it("filters instants by the user's local days", () => {
    const w = buildWhere(table("health_metrics"), "u1", { from: "2026-11-01", to: "2026-11-01" }, "Asia/Kolkata", true);
    expect(w.measuredAt).toEqual({ gte: new Date("2026-10-31T18:30:00.000Z"), lt: new Date("2026-11-01T18:30:00.000Z") });
  });

  it("reaches through parents for child tables", () => {
    const w = buildWhere(table("exercise_sets"), "u1", { from: "2026-11-01", to: "2026-11-02" }, "UTC", true);
    expect(w.sessionExercise).toEqual({ session: { localDate: { gte: new Date("2026-11-01T00:00:00.000Z"), lte: new Date("2026-11-02T00:00:00.000Z") } } });
  });

  it("ignores the range for definition tables", () => {
    expect(buildWhere(table("recipes"), "u1", { from: "2026-11-01", to: "2026-11-02" }, "UTC", true)).toEqual({ userId: "u1", deletedAt: null });
  });
});

describe("envelopeHead", () => {
  it("opens a valid JSON document up to the data object", () => {
    const head = envelopeHead({ exportedAt: new Date("2026-11-30T10:00:00.000Z"), timezone: "Asia/Kolkata", from: null, to: null, modules: ["photos", "water"] });
    const doc = JSON.parse(`${head}}}`);
    expect(doc).toMatchObject({
      exportedAt: "2026-11-30T10:00:00.000Z",
      app: "PULSE",
      schemaVersion: 1,
      timezone: "Asia/Kolkata",
      range: { from: null, to: null },
      data: {},
    });
    expect(doc.units.timestamps).toBe("ISO 8601 UTC");
    expect(doc.notes.join(" ")).toContain("separately");
  });

  it("only mentions photos when they are included", () => {
    const head = envelopeHead({ exportedAt: new Date(), timezone: "UTC", from: "2026-01-01", to: "2026-01-31", modules: ["water"] });
    expect(JSON.parse(`${head}}}`).notes.join(" ")).not.toContain("Photos");
  });
});

describe("registry", () => {
  it("has unique table names", () => {
    const names = EXPORT_TABLES.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
