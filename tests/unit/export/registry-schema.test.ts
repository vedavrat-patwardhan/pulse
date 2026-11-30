import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { EXCLUDED_MODELS, EXPORT_TABLES } from "@/modules/export/domain/registry";

type FieldEnums = Record<string, Record<string, string> | undefined>;
const enums = Prisma as unknown as FieldEnums;
const fieldsOf = (model: string) => Object.values(enums[`${model}ScalarFieldEnum`] ?? {});

describe("export registry matches the Prisma schema", () => {
  it("only names models and columns that exist", () => {
    for (const t of EXPORT_TABLES) {
      const fields = fieldsOf(t.model);
      expect(fields.length, `${t.name}: model ${t.model}`).toBeGreaterThan(0);
      expect(fields, `${t.name}: owner column`).toContain(t.userKey ?? "userId");
      for (const o of t.orderBy ?? []) for (const k of Object.keys(o)) expect(fields, `${t.name}: orderBy ${k}`).toContain(k);
      if (!t.orderBy) expect(fields, `${t.name}: needs an id to page by`).toContain("id");
      if (t.localDate) expect(fields, `${t.name}: local date source`).toContain(t.localDate.field);
      // Direct range columns (not those on a parent) must exist on this model.
      if (t.range.kind === "date" || t.range.kind === "instant") expect(fields, `${t.name}: range column`).toContain(t.range.field);
    }
  });

  it("covers every model that holds user rows, except the deliberately excluded ones", () => {
    const covered = new Set<string>([...EXPORT_TABLES.map((t) => t.model), ...EXCLUDED_MODELS]);
    const userModels = Object.keys(enums)
      .filter((k) => k.endsWith("ScalarFieldEnum"))
      .map((k) => k.replace(/ScalarFieldEnum$/, ""))
      .filter((m) => fieldsOf(m).includes("userId") || m === "UserProfile");
    const missing = userModels.filter((m) => m !== "RateLimitWindow" && !covered.has(m));
    expect(missing).toEqual([]);
  });
});
