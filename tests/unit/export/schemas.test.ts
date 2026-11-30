import { describe, expect, it } from "vitest";
import { EXPORT_MODULES } from "@/modules/export/domain/registry";
import { exportInputFromSearchParams, exportInputSchema } from "@/modules/export/schemas";
import { exportUrl, rangeDays, rangeFor, ymd } from "@/components/pulse/export/export-url";

const parse = (qs: string) => exportInputSchema.safeParse(exportInputFromSearchParams(new URLSearchParams(qs)));

describe("export query validation", () => {
  it("accepts a JSON export of several modules with a range", () => {
    const r = parse("modules=water,sleep&from=2026-11-01&to=2026-11-30&format=json");
    expect(r.success).toBe(true);
  });

  it("defaults to JSON and no range", () => {
    const r = parse("modules=water");
    expect(r.success && r.data).toMatchObject({ format: "json", from: undefined });
  });

  it("expands modules=all", () => {
    const r = parse("modules=all");
    expect(r.success && r.data.modules).toEqual([...EXPORT_MODULES]);
  });

  it("rejects unknown modules, bad dates, half ranges and backwards ranges", () => {
    expect(parse("modules=nope").success).toBe(false);
    expect(parse("modules=").success).toBe(false);
    expect(parse("modules=water&from=2026-13-01&to=2026-12-01").success).toBe(false);
    expect(parse("modules=water&from=2026-11-01").success).toBe(false);
    expect(parse("modules=water&from=2026-11-30&to=2026-11-01").success).toBe(false);
  });

  it("caps explicit ranges at 3 years", () => {
    expect(parse("modules=water&from=2023-12-02&to=2026-12-01").success).toBe(true);
    expect(parse("modules=water&from=2023-11-30&to=2026-12-01").success).toBe(false);
  });

  it("CSV needs exactly one module, and a table when the module has several", () => {
    expect(parse("modules=water,sleep&format=csv").success).toBe(false);
    expect(parse("modules=water&format=csv").success).toBe(true);
    expect(parse("modules=training&format=csv").success).toBe(false);
    expect(parse("modules=training&format=csv&table=exercise_sets").success).toBe(true);
    expect(parse("modules=training&format=csv&table=meals").success).toBe(false);
    expect(parse("modules=water&format=json&table=water_logs").success).toBe(false);
  });
});

describe("export url helpers", () => {
  it("computes the quick ranges from today, inclusive", () => {
    expect(rangeFor("7d", "2026-11-30", null)).toEqual({ from: "2026-11-24", to: "2026-11-30" });
    expect(rangeFor("30d", "2026-11-30", null)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(rangeFor("all", "2026-11-30", null)).toBeNull();
    expect(rangeDays({ from: "2026-11-24", to: "2026-11-30" })).toBe(7);
  });

  it("formats picker dates in local time", () => {
    expect(ymd(new Date(2026, 10, 5))).toBe("2026-11-05");
  });

  it("builds the download url", () => {
    expect(exportUrl({ modules: ["water", "sleep"], range: { from: "2026-11-01", to: "2026-11-30" }, format: "json" })).toBe(
      "/api/export?modules=water%2Csleep&format=json&from=2026-11-01&to=2026-11-30",
    );
    expect(exportUrl({ modules: ["training"], range: null, format: "csv", table: "exercise_sets" })).toBe(
      "/api/export?modules=training&format=csv&table=exercise_sets",
    );
  });
});
