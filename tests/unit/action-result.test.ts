import { describe, expect, it } from "vitest";
import { z } from "zod";
import { toActionResult } from "@/lib/action-result";
import { ConflictError, InvalidInputError, InvalidTransitionError, NotFoundError } from "@/lib/errors";

describe("toActionResult", () => {
  it("wraps success", async () => {
    expect(await toActionResult(async () => 42)).toEqual({ ok: true, data: 42 });
  });

  it("maps known domain errors to codes", async () => {
    const fail = (e: Error) =>
      toActionResult(async () => {
        throw e;
      });
    expect(await fail(new ConflictError("X", "1", 2))).toMatchObject({ ok: false, code: "conflict" });
    expect(await fail(new NotFoundError("X"))).toMatchObject({ ok: false, code: "not_found" });
    expect(await fail(new InvalidTransitionError("start", "completed"))).toMatchObject({ ok: false, code: "invalid" });
    expect(await fail(new InvalidInputError("nope"))).toEqual({ ok: false, code: "invalid", error: "nope" });
  });

  it("maps ZodError to invalid with the first issue", async () => {
    const r = await toActionResult(async () => z.object({ a: z.string() }).parse({ a: 1 }));
    expect(r).toMatchObject({ ok: false, code: "invalid" });
    expect((r as { error: string }).error).toMatch(/^a: /);
  });

  it("maps a Prisma unique violation (P2002) on a client id to not_found, never a 500", async () => {
    const p2002 = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    expect(await toActionResult(async () => { throw p2002; })).toMatchObject({ ok: false, code: "not_found" });
  });

  it("mapDbError only rewrites P2002", async () => {
    const { mapDbError, NotFoundError } = await import("@/lib/errors");
    expect(mapDbError(Object.assign(new Error("x"), { code: "P2002" }))).toBeInstanceOf(NotFoundError);
    const other = Object.assign(new Error("x"), { code: "P2003" });
    expect(mapDbError(other)).toBe(other);
    expect(mapDbError("boom")).toBe("boom");
  });
});
