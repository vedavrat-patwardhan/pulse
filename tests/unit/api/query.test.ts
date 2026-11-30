import { describe, expect, it } from "vitest";
import { buildOpenApi } from "@/modules/api-access/openapi";
import { aggregateSummaries, type SummaryDayLike } from "@/modules/api-access/domain/aggregate";
import { weekStartFromParam } from "@/modules/api-access/domain/week";
import {
  createTokenSchema,
  dailyQuerySchema,
  measurementsQuerySchema,
  paramsToObject,
  rangeQuerySchema,
  weekQuerySchema,
} from "@/modules/api-access/schemas";

const q = (qs: string) => paramsToObject(new URLSearchParams(qs));

describe("range query", () => {
  it("accepts ISO dates", () => {
    expect(rangeQuerySchema.parse(q("from=2026-11-01&to=2026-11-30"))).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("requires both dates, real dates, and the right order", () => {
    expect(rangeQuerySchema.safeParse(q("from=2026-11-01")).success).toBe(false);
    expect(rangeQuerySchema.safeParse(q("from=2026-02-30&to=2026-03-01")).success).toBe(false);
    expect(rangeQuerySchema.safeParse(q("from=11/01/2026&to=11/30/2026")).success).toBe(false);
    expect(rangeQuerySchema.safeParse(q("from=2026-11-30&to=2026-11-01")).success).toBe(false);
  });

  it("allows at most 400 days", () => {
    expect(rangeQuerySchema.safeParse(q("from=2025-10-27&to=2026-11-30")).success).toBe(true); // 400 days
    expect(rangeQuerySchema.safeParse(q("from=2025-10-26&to=2026-11-30")).success).toBe(false); // 401 days
  });
});

describe("other queries", () => {
  it("daily needs one date", () => {
    expect(dailyQuerySchema.parse(q("date=2026-11-30"))).toEqual({ date: "2026-11-30" });
    expect(dailyQuerySchema.safeParse(q("")).success).toBe(false);
  });

  it("measurements takes both dates or neither", () => {
    expect(measurementsQuerySchema.safeParse(q("")).success).toBe(true);
    expect(measurementsQuerySchema.safeParse(q("from=2026-11-01&to=2026-11-30")).success).toBe(true);
    expect(measurementsQuerySchema.safeParse(q("from=2026-11-01")).success).toBe(false);
  });

  it("week snaps to Monday and takes ISO weeks", () => {
    expect(weekQuerySchema.parse(q("week=2026-11-04"))).toEqual({ week: "2026-11-02" });
    expect(weekQuerySchema.parse(q("week=2026-W48"))).toEqual({ week: "2026-11-23" });
    expect(weekQuerySchema.safeParse(q("week=banana")).success).toBe(false);
  });
});

describe("weekStartFromParam", () => {
  it("handles year boundaries and week 53", () => {
    expect(weekStartFromParam("2026-01-01")).toBe("2025-12-29");
    expect(weekStartFromParam("2026-W01")).toBe("2025-12-29");
    expect(weekStartFromParam("2020-W53")).toBe("2020-12-28");
    expect(weekStartFromParam("2026-W53")).toBe("2026-12-28");
    expect(weekStartFromParam("2025-W53")).toBeNull(); // 2025 has 52 ISO weeks
    expect(weekStartFromParam("2026-W00")).toBeNull();
  });
});

describe("createTokenSchema", () => {
  it("needs a name and at least one known scope", () => {
    expect(createTokenSchema.safeParse({ name: " ", scopes: ["read:summary"] }).success).toBe(false);
    expect(createTokenSchema.safeParse({ name: "x", scopes: [] }).success).toBe(false);
    expect(createTokenSchema.safeParse({ name: "x", scopes: ["write:all"] }).success).toBe(false);
  });

  it("dedupes scopes, trims the name and defaults to no expiry", () => {
    expect(createTokenSchema.parse({ name: "  Home  ", scopes: ["read:daily", "read:daily"] })).toEqual({
      name: "Home",
      scopes: ["read:daily"],
      expiresInDays: null,
    });
  });
});

const day = (date: string, over: Partial<SummaryDayLike> = {}): SummaryDayLike => ({
  date,
  computed: true,
  plannedCount: 0, completedCount: 0, skippedCount: 0,
  kcal: null, proteinG: null, carbsG: null, fatG: null, fibreG: null, waterMl: null, sleepMin: null, steps: null,
  trainingMin: null, trainingVolumeKg: null, runDistanceM: null, runDurationSec: null, checkInAvg: null, weightKg: null, painMax: null,
  ...over,
});

describe("aggregateSummaries", () => {
  it("averages only the days that have a value (missing is not zero)", () => {
    const a = aggregateSummaries([day("d1", { kcal: 2000, steps: 8000 }), day("d2", { kcal: 2200 }), day("d3")]);
    expect(a.averages.kcal).toBe(2100);
    expect(a.averages.steps).toBe(8000);
    expect(a.averages.sleepMin).toBeNull();
    expect(a.daysWithData.kcal).toBe(2);
  });

  it("ignores days that were never computed", () => {
    const never = { ...day("d2", { kcal: 9999 }), computed: false };
    const a = aggregateSummaries([day("d1", { kcal: 2000 }), never]);
    expect(a.computedDays).toBe(1);
    expect(a.averages.kcal).toBe(2000);
  });

  it("totals training, computes completion and the weight change", () => {
    const a = aggregateSummaries([
      day("d1", { plannedCount: 5, completedCount: 4, trainingMin: 45, weightKg: 80 }),
      day("d2", { plannedCount: 5, completedCount: 3, trainingMin: 30, weightKg: 79.4, painMax: 3 }),
    ]);
    expect(a.activities).toMatchObject({ planned: 10, completed: 7, completionPct: 70 });
    expect(a.totals.trainingMin).toBe(75);
    expect(a.totals.runDistanceM).toBeNull();
    expect(a.weight).toEqual({ firstKg: 80, lastKg: 79.4, changeKg: -0.6 });
    expect(a.painMax).toBe(3);
  });

  it("has no completion percentage with nothing planned", () => {
    expect(aggregateSummaries([day("d1")]).activities.completionPct).toBeNull();
  });
});

describe("openapi document", () => {
  const doc = buildOpenApi("https://pulse.example") as {
    openapi: string;
    servers: { url: string }[];
    paths: Record<string, { get: { security: unknown[] } }>;
  };

  it("is OpenAPI 3.1 and describes the six read routes", () => {
    expect(doc.openapi).toBe("3.1.0");
    expect(doc.servers[0]?.url).toBe("https://pulse.example");
    expect(Object.keys(doc.paths).sort()).toEqual(
      ["daily", "measurements", "nutrition", "summary", "training", "weekly-report"].map((p) => `/api/v1/health/${p}`).sort(),
    );
  });

  it("is read-only and every route needs a scope", () => {
    for (const path of Object.values(doc.paths)) {
      expect(Object.keys(path)).toEqual(["get"]);
      expect(path.get.security).toHaveLength(1);
    }
  });
});
