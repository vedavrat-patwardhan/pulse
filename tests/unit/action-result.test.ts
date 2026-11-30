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
});
