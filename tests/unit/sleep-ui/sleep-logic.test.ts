import { describe, expect, it } from "vitest";
import {
  averageLine,
  consistencyLine,
  consistencyLines,
  formatBand,
  lastDays,
  pickLastNight,
  plannedLine,
  targetVerdict,
  type SleepDay,
} from "@/components/pulse/sleep/sleep-logic";
import { daysAtTargetLine, stepsPoints, targetPct } from "@/components/pulse/steps/steps-logic";
import { draftFromTargets, parseTargetsDraft, profileLine, targetsSummary, type TargetValues } from "@/components/pulse/me/me-logic";

const night = (date: string, durationMin: number) =>
  ({ date, night: { durationMin } as SleepDay["night"], vsTarget: null, plannedVsActual: null }) as SleepDay;
const empty = (date: string): SleepDay => ({ date, night: null, vsTarget: null, plannedVsActual: null });

describe("sleep view logic", () => {
  it("formats the target band in every shape", () => {
    expect(formatBand(450, 480)).toBe("7h 30m–8h");
    expect(formatBand(420, null)).toBe("at least 7h");
    expect(formatBand(null, 480)).toBe("up to 8h");
    expect(formatBand(null, null)).toBeNull();
  });

  it("words the verdict against the band", () => {
    expect(targetVerdict(400, "below", 450, 480)?.text).toBe("50 min under target");
    expect(targetVerdict(500, "above", 450, 480)?.text).toBe("20 min over target");
    expect(targetVerdict(460, "within", 450, 480)?.good).toBe(true);
    expect(targetVerdict(460, null, null, null)).toBeNull();
  });

  it("describes consistency, and says nothing without enough nights", () => {
    expect(consistencyLine("Bedtime", 18)).toBe("Bedtime varies about ±18 min (very regular)");
    expect(consistencyLine("Wake time", null)).toBeNull();
    expect(consistencyLines({ n: 2, bedtimeSdMin: null, wakeSdMin: null })).toBeNull();
    expect(consistencyLines({ n: 5, bedtimeSdMin: 30, wakeSdMin: 10 })?.bed).toContain("fairly regular");
  });

  it("averages only what exists", () => {
    expect(averageLine(null, 0)).toBe("No nights logged in this range");
    expect(averageLine(432, 5)).toBe("Average 7h 12m · 5 nights logged");
    expect(averageLine(432, 1)).toContain("1 night logged");
  });

  it("describes planned vs actual", () => {
    expect(plannedLine({ bedtimeDiffMin: 15, wakeDiffMin: -2 })).toBe("Bed 15 min later than planned · woke on plan");
    expect(plannedLine({ bedtimeDiffMin: null, wakeDiffMin: null })).toBeNull();
    expect(plannedLine(null)).toBeNull();
  });

  it("picks today's night, else the latest logged one, else nothing", () => {
    const days = [night("2026-11-27", 400), empty("2026-11-28"), empty("2026-11-29")];
    expect(pickLastNight(days, "2026-11-29")).toMatchObject({ isToday: false, day: { date: "2026-11-27" } });
    expect(pickLastNight([...days.slice(0, 2), night("2026-11-29", 450)], "2026-11-29")?.isToday).toBe(true);
    expect(pickLastNight([empty("2026-11-29")], "2026-11-29")).toBeNull();
  });

  it("takes the last n days", () => {
    expect(lastDays([1, 2, 3, 4], 2)).toEqual([3, 4]);
    expect(lastDays([1, 2], 7)).toEqual([1, 2]);
  });
});

describe("steps view logic", () => {
  const day = (date: string, steps: number | null) => ({ date, steps, source: null, activeMinutes: null, walkingMinutes: null, version: null });
  it("keeps missing days as null and flags days at target", () => {
    const pts = stepsPoints([day("2026-11-28", 9000), day("2026-11-29", null)], 8000);
    expect(pts.map((p) => p.steps)).toEqual([9000, null]);
    expect(pts.map((p) => p.atTarget)).toEqual([true, false]);
  });
  it("computes target progress without inventing values", () => {
    expect(targetPct(4000, 8000)).toBe(50);
    expect(targetPct(12000, 8000)).toBe(100);
    expect(targetPct(null, 8000)).toBeNull();
    expect(targetPct(4000, null)).toBeNull();
  });
  it("words days at target", () => {
    expect(daysAtTargetLine(3, 10)).toBe("3 of 10 logged days");
    expect(daysAtTargetLine(null, 10)).toBeNull();
  });
});

describe("me logic", () => {
  const base: TargetValues = {
    kcalTarget: 2200, proteinMinG: 130, proteinMaxG: 145, fatMinG: null, fatMaxG: null, fibreTargetG: null, waterTargetMl: null,
    stepsTarget: 8000, sleepTargetMinMin: 450, sleepTargetMaxMin: 480, wakeMinute: 300, bedMinute: 1320,
  };
  it("summarises targets", () => {
    expect(targetsSummary(base)).toBe("2,200 kcal · P 130–145 g");
    expect(targetsSummary({ ...base, kcalTarget: null, proteinMinG: null, proteinMaxG: null })).toBe("8,000 steps");
    expect(targetsSummary({ ...base, kcalTarget: null, proteinMinG: null, proteinMaxG: null, stepsTarget: null })).toBe("Not set");
  });
  it("round-trips a draft", () => {
    const parsed = parseTargetsDraft(draftFromTargets(base));
    expect(parsed).toEqual({ ok: true, targets: base });
  });
  it("treats empty boxes as null and rejects bad input", () => {
    const draft = { ...draftFromTargets(base), kcalTarget: "", fibreTargetG: "" };
    const ok = parseTargetsDraft(draft);
    expect(ok.ok && ok.targets.kcalTarget).toBeNull();
    expect(parseTargetsDraft({ ...draft, proteinMinG: "200" })).toMatchObject({ ok: false, field: "proteinMinG" });
    expect(parseTargetsDraft({ ...draft, stepsTarget: "abc" })).toMatchObject({ ok: false, field: "stepsTarget" });
    expect(parseTargetsDraft({ ...draft, sleepTargetMaxMin: "30" })).toMatchObject({ ok: false, field: "sleepTargetMaxMin" });
  });
  it("keeps a post-midnight bedtime after midnight", () => {
    const parsed = parseTargetsDraft({ ...draftFromTargets(base), bedMinute: "00:30" });
    expect(parsed.ok && parsed.targets.bedMinute).toBe(1470);
  });
  it("builds the profile line from what is known", () => {
    expect(profileLine({ displayName: "Sam", age: 26, heightCm: 174 })).toBe("Sam · 26 · 174 cm");
    expect(profileLine({ displayName: null, age: null, heightCm: null })).toBe("Your profile");
  });
});
