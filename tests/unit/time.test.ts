import { describe, expect, it } from "vitest";
import {
  durationMinutes,
  formatMinute,
  instantToLocalMinute,
  localDayBounds,
  plannedToInstant,
  todayIn,
} from "@/lib/time";

const IST = "Asia/Kolkata";
const NY = "America/New_York";

describe("todayIn", () => {
  it("flips at IST midnight (18:30 UTC)", () => {
    expect(todayIn(IST, new Date("2026-03-09T18:29:59.999Z"))).toBe("2026-03-09");
    expect(todayIn(IST, new Date("2026-03-09T18:30:00.000Z"))).toBe("2026-03-10");
  });
});

describe("localDayBounds", () => {
  it("returns IST midnight to next IST midnight as UTC instants", () => {
    const { start, end } = localDayBounds("2026-03-10", IST);
    expect(start.toISOString()).toBe("2026-03-09T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-03-10T18:30:00.000Z");
  });

  it("is 23h long on the New York spring-forward day", () => {
    const { start, end } = localDayBounds("2026-03-08", NY);
    expect(start.toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(23);
  });

  it("is 25h long on the New York fall-back day", () => {
    const { start, end } = localDayBounds("2026-11-01", NY);
    expect((end.getTime() - start.getTime()) / 3_600_000).toBe(25);
  });

  it("rejects malformed dates", () => {
    expect(() => localDayBounds("2026-3-1", IST)).toThrow();
  });
});

describe("plannedToInstant", () => {
  it("maps 05:40 IST to 00:10 UTC", () => {
    expect(plannedToInstant("2026-03-10", 340, IST).toISOString()).toBe("2026-03-10T00:10:00.000Z");
  });

  it("rolls minutes >= 1440 into the next day", () => {
    // 1500 = 25:00 -> 01:00 IST on 11 Mar = 19:30 UTC on 10 Mar
    expect(plannedToInstant("2026-03-10", 1500, IST).toISOString()).toBe("2026-03-10T19:30:00.000Z");
    expect(plannedToInstant("2026-03-10", 1440, IST).getTime()).toBe(
      localDayBounds("2026-03-10", IST).end.getTime(),
    );
  });

  it("uses wall-clock time across the New York spring-forward gap", () => {
    expect(plannedToInstant("2026-03-08", 340, NY).toISOString()).toBe("2026-03-08T09:40:00.000Z"); // EDT
    expect(plannedToInstant("2026-03-07", 340, NY).toISOString()).toBe("2026-03-07T10:40:00.000Z"); // EST
  });
});

describe("instantToLocalMinute", () => {
  it("inverts plannedToInstant, including after-midnight minutes", () => {
    for (const minute of [0, 340, 1439, 1500, 2879]) {
      const instant = plannedToInstant("2026-03-10", minute, IST);
      expect(instantToLocalMinute(instant, "2026-03-10", IST)).toBe(minute);
    }
  });

  it("round-trips on a DST day", () => {
    for (const minute of [60, 180, 340, 1500]) {
      const instant = plannedToInstant("2026-03-08", minute, NY);
      expect(instantToLocalMinute(instant, "2026-03-08", NY)).toBe(minute);
    }
  });

  it("is negative for instants on the previous local day", () => {
    const instant = plannedToInstant("2026-03-09", 1380, IST); // 23:00 on the 9th
    expect(instantToLocalMinute(instant, "2026-03-10", IST)).toBe(-60);
  });
});

describe("formatMinute", () => {
  it("formats HH:mm and wraps past midnight", () => {
    expect(formatMinute(340)).toBe("05:40");
    expect(formatMinute(0)).toBe("00:00");
    expect(formatMinute(1439)).toBe("23:59");
    expect(formatMinute(1780)).toBe("05:40");
  });
});

describe("durationMinutes", () => {
  it("subtracts paused time and never goes negative", () => {
    const start = new Date("2026-03-10T00:00:00Z");
    const end = new Date("2026-03-10T01:00:00Z");
    expect(durationMinutes(start, end, 0)).toBe(60);
    expect(durationMinutes(start, end, 10 * 60_000)).toBe(50);
    expect(durationMinutes(start, end, 2 * 3_600_000)).toBe(0);
  });
});

describe("isValidTimeZone / safeTimeZone", () => {
  it("accepts IANA zones and rejects junk", async () => {
    const { isValidTimeZone, safeTimeZone } = await import("@/lib/time");
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
    expect(safeTimeZone("Not/AZone")).toBe("Asia/Kolkata");
    expect(safeTimeZone("Europe/London")).toBe("Europe/London");
  });
});
