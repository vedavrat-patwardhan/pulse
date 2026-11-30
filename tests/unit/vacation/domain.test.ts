import { describe, expect, it } from "vitest";
import { startVacationSchema, updateVacationSchema } from "@/modules/vacation/schemas";
import {
  classifyVacations,
  expandRange,
  findOverlap,
  isOnVacation,
  rangeProblem,
  rangesOverlap,
  vacationDateSet,
  vacationLength,
} from "@/modules/vacation/domain/vacation";
import { formatVacationRange, vacationRowSummary } from "@/components/pulse/vacation/vacation-logic";

const v = (id: string, startDate: string, endDate: string) => ({ id, startDate, endDate });

describe("vacation ranges", () => {
  it("counts inclusive days", () => {
    expect(vacationLength("2026-12-01", "2026-12-01")).toBe(1);
    expect(vacationLength("2026-12-01", "2026-12-17")).toBe(17);
    expect(vacationLength("2026-12-30", "2027-01-02")).toBe(4);
  });

  it("expands an inclusive range across month and year ends", () => {
    expect(expandRange("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(expandRange("2026-12-05", "2026-12-05")).toEqual(["2026-12-05"]);
    expect(expandRange("2026-12-06", "2026-12-05")).toEqual([]);
  });

  it("rejects an end before the start and a range over 366 days", () => {
    expect(rangeProblem("2026-12-05", "2026-12-04")).toMatch(/before/);
    expect(rangeProblem("2026-12-05", "2026-12-05")).toBeNull();
    expect(rangeProblem("2026-01-01", "2026-12-31")).toBeNull();
    expect(rangeProblem("2026-01-01", "2027-01-02")).toMatch(/366/);
    expect(rangeProblem("2028-01-01", "2028-12-31")).toBeNull(); // leap year: 366 days
  });
});

describe("isOnVacation / overlap", () => {
  const list = [v("a", "2026-12-10", "2026-12-17"), v("b", "2027-01-05", "2027-01-05")];

  it("is inclusive at both ends", () => {
    expect(isOnVacation(list, "2026-12-09")).toBe(false);
    expect(isOnVacation(list, "2026-12-10")).toBe(true);
    expect(isOnVacation(list, "2026-12-17")).toBe(true);
    expect(isOnVacation(list, "2026-12-18")).toBe(false);
    expect(isOnVacation(list, "2027-01-05")).toBe(true);
    expect(isOnVacation([], "2026-12-10")).toBe(false);
  });

  it("detects overlap, including touching days, and ignores the vacation being edited", () => {
    expect(rangesOverlap(v("x", "2026-12-17", "2026-12-20"), list[0])).toBe(true);
    expect(rangesOverlap(v("x", "2026-12-18", "2026-12-20"), list[0])).toBe(false);
    expect(findOverlap(list, { startDate: "2026-12-01", endDate: "2026-12-10" })?.id).toBe("a");
    expect(findOverlap(list, { startDate: "2026-12-01", endDate: "2026-12-09" })).toBeNull();
    expect(findOverlap(list, { startDate: "2026-12-11", endDate: "2026-12-12" }, "a")).toBeNull();
    expect(findOverlap(list, { startDate: "2026-12-01", endDate: "2027-02-01" }, "a")?.id).toBe("b");
  });

  it("builds the set of vacation dates inside a window", () => {
    const set = vacationDateSet(list, "2026-12-15", "2027-01-05");
    expect([...set].sort()).toEqual(["2026-12-15", "2026-12-16", "2026-12-17", "2027-01-05"]);
    expect(vacationDateSet(list, "2026-11-01", "2026-11-30").size).toBe(0);
  });
});

describe("classifyVacations", () => {
  const list = [v("past", "2026-11-01", "2026-11-05"), v("now", "2026-11-28", "2026-12-03"), v("soon", "2026-12-20", "2026-12-27"), v("old", "2026-10-01", "2026-10-02")];
  it("splits current, upcoming (soonest first) and past (latest first)", () => {
    const c = classifyVacations(list, "2026-11-30");
    expect(c.current?.id).toBe("now");
    expect(c.upcoming.map((x) => x.id)).toEqual(["soon"]);
    expect(c.past.map((x) => x.id)).toEqual(["past", "old"]);
  });
  it("has no current outside every range", () => {
    expect(classifyVacations(list, "2026-12-10").current).toBeNull();
  });
});

describe("schemas", () => {
  const id = "0192f0aa-0000-7000-8000-000000000001";
  it("accepts a start, trims and nulls an empty note", () => {
    expect(startVacationSchema.parse({ id, startDate: "2026-12-01", endDate: "2026-12-05", note: "  " }).note).toBeNull();
    expect(startVacationSchema.parse({ id, startDate: "2026-12-01", endDate: "2026-12-05", note: " Goa " }).note).toBe("Goa");
  });
  it("rejects bad dates and unknown patch keys", () => {
    expect(() => startVacationSchema.parse({ id, startDate: "2026-02-30", endDate: "2026-03-05" })).toThrow();
    expect(() => updateVacationSchema.parse({ id, baseVersion: 1, patch: { userId: "x" } })).toThrow();
  });
});

describe("vacation labels", () => {
  it("formats ranges and the /me summary", () => {
    expect(formatVacationRange({ startDate: "2026-12-03", endDate: "2026-12-17" }, "2026-11-30")).toBe("3 Dec to 17 Dec");
    expect(formatVacationRange({ startDate: "2026-12-03", endDate: "2026-12-03" }, "2026-11-30")).toBe("3 Dec");
    expect(formatVacationRange({ startDate: "2026-12-30", endDate: "2027-01-03" }, "2026-11-30")).toBe("30 Dec to 3 Jan 2027");
    expect(vacationRowSummary({ current: { endDate: "2026-12-17" }, next: null }, "2026-12-01")).toBe("On vacation until 17 Dec");
    expect(vacationRowSummary({ current: null, next: { startDate: "2026-12-20" } }, "2026-12-01")).toBe("Next: from 20 Dec");
  });
});
