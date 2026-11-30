import { describe, expect, it } from "vitest";
import { defaultRulesFromPrefs } from "@/modules/notifications/domain/defaults";
import { describeSchedule } from "@/modules/notifications/domain/describe";
import { scheduleSchema } from "@/modules/notifications/domain/types";

const ALL_ON = { wake: true, workout: true, meals: true, water: true, movement: true, sleep: true, checkin: true };
const settings: { wakeMinute: number | null; bedMinute: number | null } = { wakeMinute: 340, bedMinute: 22 * 60 + 30 };
const byKind = (prefs: unknown, s = settings) => Object.fromEntries(defaultRulesFromPrefs(prefs, s).map((r) => [r.kind, r]));

describe("defaultRulesFromPrefs", () => {
  it("builds the standard rule set from the user's own times", () => {
    const r = byKind(ALL_ON);
    expect(r.wake.schedule).toEqual({ type: "fixed", minute: 340 });
    expect(r.workout.schedule).toEqual({ type: "activity", category: ["gym", "run", "yoga"], offsetMin: -10 });
    expect(r.meal.schedule).toEqual({ type: "activity", category: "meal", offsetMin: -10 });
    expect(r.water.schedule).toEqual({ type: "interval", everyMin: 120, fromMinute: 540, toMinute: 1140 });
    expect(r.movement.schedule).toEqual({ type: "interval", everyMin: 60, fromMinute: 600, toMinute: 1050, weekdays: [1, 2, 3, 4, 5] });
    expect(r.eye_rest.schedule).toMatchObject({ type: "interval", everyMin: 60, fromMinute: 600, toMinute: 1050 });
    expect(r.sleep.schedule).toEqual({ type: "fixed", minute: 22 * 60 });
    expect(r.check_in.schedule).toEqual({ type: "fixed", minute: 21 * 60 + 30 });
    expect(Object.values(r).every((x) => x.enabled)).toBe(true);
  });
  it("creates every kind but only enables the ones the user chose", () => {
    const r = byKind({ wake: true, water: false });
    expect(r.wake.enabled).toBe(true);
    expect(r.water.enabled).toBe(false);
    expect(r.movement.enabled).toBe(false);
    expect(r.eye_rest.enabled).toBe(false);
    expect(Object.keys(byKind(null))).toContain("water");
    expect(Object.values(byKind(null)).every((x) => !x.enabled)).toBe(true);
  });
  it("skips wake and sleep without the user's wake/bed times", () => {
    const r = byKind(ALL_ON, { wakeMinute: null, bedMinute: null });
    expect(r.wake).toBeUndefined();
    expect(r.sleep).toBeUndefined();
    expect(r.water).toBeDefined();
  });
  it("wraps wind-down before midnight bedtimes", () => {
    expect(byKind(ALL_ON, { wakeMinute: 360, bedMinute: 15 }).sleep.schedule).toEqual({ type: "fixed", minute: 1425 });
  });
  it("only produces valid schedules", () => {
    for (const rule of defaultRulesFromPrefs(ALL_ON, settings)) expect(scheduleSchema.safeParse(rule.schedule).success).toBe(true);
  });
  it("lets wake bypass quiet hours", () => {
    expect(byKind(ALL_ON).wake.respectQuietHours).toBe(false);
    expect(byKind(ALL_ON).water.respectQuietHours).toBe(true);
  });
});

describe("describeSchedule", () => {
  it("reads in words", () => {
    expect(describeSchedule({ type: "fixed", minute: 340 })).toBe("05:40, every day");
    expect(describeSchedule({ type: "interval", everyMin: 60, fromMinute: 600, toMinute: 1050, weekdays: [1, 2, 3, 4, 5] })).toBe("Every hour, 10:00 to 17:30, weekdays");
    expect(describeSchedule({ type: "interval", everyMin: 120, fromMinute: 540, toMinute: 1140 })).toBe("Every 2 hours, 09:00 to 19:00, every day");
    expect(describeSchedule({ type: "activity", category: ["gym", "run", "yoga"], offsetMin: -10 })).toBe("10 min before planned gym, run or yoga");
  });
});
