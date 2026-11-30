import { describe, expect, it } from "vitest";
import { addDays, fromDbDate, isLocalDate, localDateSchema, toDbDate, weekdayOf } from "@/lib/local-date";

describe("local-date", () => {
  it("round-trips through the UTC-midnight Date", () => {
    const d = toDbDate("2026-12-01");
    expect(d.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(fromDbDate(d)).toBe("2026-12-01");
  });

  it("validates real calendar dates only", () => {
    expect(isLocalDate("2026-02-28")).toBe(true);
    expect(isLocalDate("2028-02-29")).toBe(true);
    expect(isLocalDate("2026-02-30")).toBe(false);
    expect(isLocalDate("2026-13-01")).toBe(false);
    expect(isLocalDate("2026-1-1")).toBe(false);
    expect(isLocalDate(20261201)).toBe(false);
    expect(localDateSchema.safeParse("nope").success).toBe(false);
    expect(localDateSchema.safeParse("2026-12-01").success).toBe(true);
  });

  it("toDbDate rejects invalid input", () => {
    expect(() => toDbDate("2026-02-30")).toThrow();
  });

  it("addDays crosses month and year boundaries, in both directions", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-01", 0)).toBe("2026-12-01");
    expect(addDays("2026-12-01", 7)).toBe("2026-12-08");
  });

  it("weekdayOf is 0..6 with Sunday = 0", () => {
    expect(weekdayOf("2026-11-29")).toBe(0); // Sunday
    expect(weekdayOf("2026-11-30")).toBe(1); // Monday
    expect(weekdayOf("2026-12-05")).toBe(6); // Saturday
  });
});
