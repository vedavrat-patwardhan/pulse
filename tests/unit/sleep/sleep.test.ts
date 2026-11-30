import { describe, expect, it } from "vitest";
import {
  averageDuration, clockDiffMin, durationVsTarget, minutesFromNoon, plannedVsActual, resolveSleepMinutes,
  sleepConsistency, sleepDurationMin,
} from "@/modules/sleep/domain/sleep";
import { plannedToInstant } from "@/lib/time";

const TZ = "Asia/Kolkata";

describe("sleep times", () => {
  it("a night crossing midnight puts bedtime on the evening before the wake date", () => {
    const m = resolveSleepMinutes({ bedtimeMinute: 23 * 60 + 30, wakeMinute: 6 * 60 });
    expect(m).toEqual({ bedtime: -30, onset: null, wake: 360 });
    const bed = plannedToInstant("2026-11-30", m.bedtime, TZ);
    const wake = plannedToInstant("2026-11-30", m.wake, TZ);
    expect(sleepDurationMin(bed, null, wake)).toBe(6 * 60 + 30);
    expect(bed.toISOString()).toBe("2026-11-29T18:00:00.000Z"); // 23:30 IST on the 29th
  });
  it("an after-midnight bedtime stays on the wake date", () => {
    expect(resolveSleepMinutes({ bedtimeMinute: 60, wakeMinute: 7 * 60 })).toEqual({ bedtime: 60, onset: null, wake: 420 });
  });
  it("onset is the first occurrence after bedtime, also across midnight", () => {
    const m = resolveSleepMinutes({ bedtimeMinute: 23 * 60 + 50, onsetMinute: 10, wakeMinute: 6 * 60 });
    expect(m.bedtime).toBe(-10);
    expect(m.onset).toBe(10);
  });
  it("duration runs from onset when present, else bedtime", () => {
    const bed = new Date("2026-11-29T16:30:00Z");
    const onset = new Date("2026-11-29T17:00:00Z");
    const wake = new Date("2026-11-30T00:30:00Z");
    expect(sleepDurationMin(bed, null, wake)).toBe(480);
    expect(sleepDurationMin(bed, onset, wake)).toBe(450);
  });
});

describe("averages and target band", () => {
  it("ignores missing nights, null when none", () => {
    expect(averageDuration([{ durationMin: 420 }, null, { durationMin: 480 }, null])).toEqual({ avgMin: 450, count: 2 });
    expect(averageDuration([null, null])).toEqual({ avgMin: null, count: 0 });
  });
  it("positions duration against the band", () => {
    expect(durationVsTarget(400, 450, 480)).toBe("below");
    expect(durationVsTarget(460, 450, 480)).toBe("within");
    expect(durationVsTarget(500, 450, 480)).toBe("above");
    expect(durationVsTarget(500, null, null)).toBeNull();
  });
});

describe("consistency", () => {
  const night = (bed: number, wake: number) => ({ durationMin: 450, bedtimeMinute: bed, wakeMinute: wake });
  it("measures around noon so 23:59 and 00:01 are 2 minutes apart", () => {
    expect(minutesFromNoon(23 * 60 + 59) - minutesFromNoon(1)).toBe(-2);
    const c = sleepConsistency([night(1439, 360), night(1, 360), night(1439, 360), night(1, 360)]);
    expect(c.bedtimeSdMin).toBe(1);
    expect(c.wakeSdMin).toBe(0);
  });
  it("needs at least 3 nights and skips missing ones", () => {
    expect(sleepConsistency([night(1380, 360), null, night(1390, 360)]).bedtimeSdMin).toBeNull();
    const c = sleepConsistency([night(1380, 360), null, night(1400, 365), night(1360, 355)]);
    expect(c.n).toBe(3);
    expect(c.bedtimeSdMin).toBeGreaterThan(0);
  });
  it("identical times have zero deviation", () => {
    const c = sleepConsistency([night(1320, 300), night(1320, 300), night(1320, 300)]);
    expect(c).toEqual({ n: 3, bedtimeSdMin: 0, wakeSdMin: 0 });
  });
});

describe("planned vs actual", () => {
  it("is signed and wraps around midnight", () => {
    expect(clockDiffMin(30, 1410)).toBe(60); // 00:30 vs planned 23:30 = 60 late
    expect(clockDiffMin(1410, 30)).toBe(-60);
    expect(plannedVsActual({ bedtimeMinute: 1350, wakeMinute: 310 }, { bedMinute: 1320, wakeMinute: 300 })).toEqual({
      bedtimeDiffMin: 30,
      wakeDiffMin: 10,
    });
    expect(plannedVsActual({ bedtimeMinute: 1350, wakeMinute: 310 }, { bedMinute: null, wakeMinute: null })).toEqual({
      bedtimeDiffMin: null,
      wakeDiffMin: null,
    });
  });
});
