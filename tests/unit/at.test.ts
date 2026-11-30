import { describe, expect, it } from "vitest";
import { resolveAt } from "@/lib/at";
import { InvalidInputError } from "@/lib/errors";

const now = new Date("2026-12-01T12:00:00.000Z");
const off = (ms: number) => new Date(now.getTime() + ms).toISOString();

describe("resolveAt", () => {
  it("defaults to now", () => {
    expect(resolveAt(undefined, now)).toBe(now);
  });
  it("accepts times within 2 minutes ahead and 48 hours back", () => {
    expect(resolveAt(off(60_000), now).toISOString()).toBe(off(60_000));
    expect(resolveAt(off(-30 * 60_000), now).toISOString()).toBe(off(-30 * 60_000));
    expect(resolveAt(off(-48 * 3_600_000), now).toISOString()).toBe(off(-48 * 3_600_000));
  });
  it("rejects later than 2 minutes ahead or older than 48 hours", () => {
    expect(() => resolveAt(off(3 * 60_000), now)).toThrow(InvalidInputError);
    expect(() => resolveAt(off(-48 * 3_600_000 - 1), now)).toThrow(InvalidInputError);
  });
});
