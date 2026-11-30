import { describe, expect, it } from "vitest";
import { buildNotification } from "@/modules/notifications/domain/copy";
import { dueReminders, isInQuietHours, type DueInput } from "@/modules/notifications/domain/due";
import type { RuleForDue, Schedule } from "@/modules/notifications/domain/types";

const KOLKATA = "Asia/Kolkata"; // UTC+5:30
// Tuesday 2026-12-01. 10:00 IST = 04:30Z.
const at = (iso: string) => new Date(iso);

function rule(over: Partial<RuleForDue> & { schedule: Schedule }): RuleForDue {
  return { id: "r1", kind: "movement", enabled: true, respectQuietHours: true, snoozedUntil: null, lastSentAt: null, ...over };
}
function run(rules: RuleForDue[], nowUtc: string, extra: Partial<DueInput> = {}) {
  return dueReminders({ rules, nowUtc: at(nowUtc), tz: KOLKATA, quietHours: null, todaysActivities: [], lastSentAt: null, ...extra });
}
const interval = (over: Partial<Extract<Schedule, { type: "interval" }>> = {}): Schedule => ({
  type: "interval",
  everyMin: 60,
  fromMinute: 600,
  toMinute: 1050,
  ...over,
});

describe("fixed reminders", () => {
  const r = rule({ kind: "wake", schedule: { type: "fixed", minute: 340 } }); // 05:40 IST = 00:10Z
  it("is due anywhere in the 5-minute window containing the slot", () => {
    expect(run([r], "2026-12-01T00:10:00Z")).toHaveLength(1);
    expect(run([r], "2026-12-01T00:14:59Z")).toHaveLength(1);
    expect(run([r], "2026-12-01T00:09:59Z")).toHaveLength(0);
    expect(run([r], "2026-12-01T00:15:00Z")).toHaveLength(0);
  });
  it("uses the user's timezone, not UTC", () => {
    expect(dueReminders({ rules: [r], nowUtc: at("2026-12-01T05:40:00Z"), tz: "UTC", quietHours: null, todaysActivities: [], lastSentAt: null })).toHaveLength(1);
    expect(run([r], "2026-12-01T05:40:00Z")).toHaveLength(0);
  });
  it("respects weekday filters (Sunday = 0)", () => {
    const tue = rule({ schedule: { type: "fixed", minute: 340, weekdays: [2] } });
    const mon = rule({ schedule: { type: "fixed", minute: 340, weekdays: [1] } });
    expect(run([tue], "2026-12-01T00:10:00Z")).toHaveLength(1);
    expect(run([mon], "2026-12-01T00:10:00Z")).toHaveLength(0);
  });
  it("uses the local weekday across the UTC date line", () => {
    // 2026-12-01 23:30 UTC is already Wednesday 05:00 in Kolkata.
    const wed = rule({ schedule: { type: "fixed", minute: 300, weekdays: [3] } });
    expect(run([wed], "2026-12-01T23:30:00Z")).toHaveLength(1);
  });
});

describe("skipping", () => {
  const base = { schedule: { type: "fixed", minute: 340 } as Schedule };
  it("skips disabled, snoozed and already-sent slots", () => {
    const now = "2026-12-01T00:11:00Z";
    expect(run([rule({ ...base, enabled: false })], now)).toHaveLength(0);
    expect(run([rule({ ...base, snoozedUntil: at("2026-12-01T01:00:00Z") })], now)).toHaveLength(0);
    expect(run([rule({ ...base, snoozedUntil: at("2026-12-01T00:00:00Z") })], now)).toHaveLength(1);
    // Sent at the start of this very window: not again on a retry tick.
    expect(run([rule({ ...base, lastSentAt: at("2026-12-01T00:10:05Z") })], "2026-12-01T00:13:00Z")).toHaveLength(0);
    // Sent yesterday: due again.
    expect(run([rule({ ...base, lastSentAt: at("2026-11-30T00:10:05Z") })], now)).toHaveLength(1);
  });
});

describe("quiet hours", () => {
  it("handles windows that cross midnight", () => {
    const q = { enabled: true, startMinute: 22 * 60, endMinute: 6 * 60 + 30 };
    expect(isInQuietHours(23 * 60, q)).toBe(true);
    expect(isInQuietHours(2 * 60, q)).toBe(true);
    expect(isInQuietHours(6 * 60 + 29, q)).toBe(true);
    expect(isInQuietHours(6 * 60 + 30, q)).toBe(false);
    expect(isInQuietHours(12 * 60, q)).toBe(false);
    expect(isInQuietHours(22 * 60, q)).toBe(true);
  });
  it("handles same-day windows, disabled and empty windows", () => {
    expect(isInQuietHours(13 * 60, { enabled: true, startMinute: 12 * 60, endMinute: 14 * 60 })).toBe(true);
    expect(isInQuietHours(14 * 60, { enabled: true, startMinute: 12 * 60, endMinute: 14 * 60 })).toBe(false);
    expect(isInQuietHours(13 * 60, { enabled: false, startMinute: 12 * 60, endMinute: 14 * 60 })).toBe(false);
    expect(isInQuietHours(13 * 60, { enabled: true, startMinute: 600, endMinute: 600 })).toBe(false);
    expect(isInQuietHours(5, null)).toBe(false);
  });
  it("silences rules that respect it, not those that opt out", () => {
    const q = { enabled: true, startMinute: 22 * 60, endMinute: 6 * 60 + 30 };
    const s: Schedule = { type: "fixed", minute: 340 };
    expect(run([rule({ schedule: s })], "2026-12-01T00:10:00Z", { quietHours: q })).toHaveLength(0);
    expect(run([rule({ schedule: s, respectQuietHours: false })], "2026-12-01T00:10:00Z", { quietHours: q })).toHaveLength(1);
  });
});

describe("interval reminders", () => {
  it("fires only on slots aligned to fromMinute within the window", () => {
    const r = rule({ schedule: interval() });
    expect(run([r], "2026-12-01T04:30:00Z")).toHaveLength(1); // 10:00
    expect(run([r], "2026-12-01T05:30:00Z")).toHaveLength(1); // 11:00
    expect(run([r], "2026-12-01T05:00:00Z")).toHaveLength(0); // 10:30
    expect(run([r], "2026-12-01T04:25:00Z")).toHaveLength(0); // 09:55: before the window
  });
  it("fires on the last aligned slot of a long day", () => {
    const r = rule({ schedule: interval() });
    expect(run([r], "2026-12-01T11:30:00Z")).toHaveLength(1); // 17:00
    expect(run([r], "2026-12-01T12:00:00Z")).toHaveLength(0); // 17:30 is not aligned
    expect(run([r], "2026-12-01T12:30:00Z")).toHaveLength(0); // 18:00 is past the end
  });
  it("includes the last aligned slot and stops after toMinute", () => {
    const r = rule({ schedule: interval({ everyMin: 30, fromMinute: 600, toMinute: 660 }) });
    expect(run([r], "2026-12-01T05:30:00Z")).toHaveLength(1); // 11:00 is the last slot
    expect(run([r], "2026-12-01T06:00:00Z")).toHaveLength(0); // 11:30 is past the end
  });
  it("skips weekends when limited to weekdays", () => {
    const r = rule({ schedule: interval({ weekdays: [1, 2, 3, 4, 5] }) });
    expect(run([r], "2026-12-05T04:30:00Z")).toHaveLength(0); // Saturday 10:00
    expect(run([r], "2026-12-04T04:30:00Z")).toHaveLength(1); // Friday 10:00
  });
  it("is limited to one interval notification per 45 minutes", () => {
    const r = rule({ schedule: interval() });
    const now = "2026-12-01T05:30:00Z"; // 11:00
    expect(run([r], now, { lastSentAt: at("2026-12-01T04:55:00Z") })).toHaveLength(0); // 35 min ago
    expect(run([r], now, { lastSentAt: at("2026-12-01T04:45:00Z") })).toHaveLength(1); // exactly 45 min ago
    expect(run([r], now, { lastSentAt: at("2026-12-01T04:00:00Z") })).toHaveLength(1);
  });
  it("does not limit fixed or activity reminders", () => {
    const f = rule({ kind: "wake", schedule: { type: "fixed", minute: 660 } });
    expect(run([f], "2026-12-01T05:30:00Z", { lastSentAt: at("2026-12-01T05:20:00Z") })).toHaveLength(1);
  });
});

describe("activity-relative reminders", () => {
  const workout = rule({ kind: "workout", schedule: { type: "activity", category: ["gym", "run", "yoga"], offsetMin: -10 } });
  const activities = [
    { category: "gym", plannedStartMinute: 1080, title: "Push day" }, // 18:00
    { category: "meal", plannedStartMinute: 1200, title: "Dinner" },
  ];
  it("fires at plannedStart + offset", () => {
    const due = run([workout], "2026-12-01T12:20:00Z", { todaysActivities: activities }); // 17:50 IST
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ kind: "workout", activityTitle: "Push day", offsetMin: -10, slotMinute: 1070 });
  });
  it("ignores other categories and other times", () => {
    expect(run([workout], "2026-12-01T12:30:00Z", { todaysActivities: activities })).toHaveLength(0); // 18:00
    const meal = rule({ kind: "meal", schedule: { type: "activity", category: "meal", offsetMin: -10 } });
    expect(run([meal], "2026-12-01T12:20:00Z", { todaysActivities: activities })).toHaveLength(0);
    expect(run([meal], "2026-12-01T14:20:00Z", { todaysActivities: activities })).toHaveLength(1); // 19:50
  });
  it("needs a planned activity", () => {
    expect(run([workout], "2026-12-01T12:20:00Z")).toHaveLength(0);
  });
});

describe("coalescing and copy", () => {
  const d = (kind: Parameters<typeof buildNotification>[0][number]["kind"], id = kind) => ({
    ruleId: id,
    kind,
    scheduleType: "interval" as const,
    slotMinute: 600,
    activityTitle: null,
    offsetMin: null,
  });
  it("returns null when nothing is due", () => {
    expect(buildNotification([])).toBeNull();
  });
  it("uses a per-kind tag for a single reminder", () => {
    const n = buildNotification([d("eye_rest")])!;
    expect(n).toMatchObject({ title: "PULSE", body: "Look 20 ft away for 20 seconds.", tag: "pulse-eye_rest", ruleIds: ["eye_rest"] });
  });
  it("merges several due reminders into one, most specific first", () => {
    const n = buildNotification([d("water"), d("movement")])!;
    expect(n.body).toBe("Stand up and stretch, or take a short walk. Also: water.");
    expect(n.tag).toBe("pulse-reminders");
    expect(n.ruleIds.sort()).toEqual(["movement", "water"]);
  });
  it("mentions the activity and lead time", () => {
    const n = buildNotification([{ ...d("workout"), activityTitle: "Push day", offsetMin: -10 }])!;
    expect(n.body).toContain("Push day is coming up in 10 minutes");
  });
  it("keeps water copy free of quotas and pressure", () => {
    const body = buildNotification([d("water")])!.body.toLowerCase();
    expect(body).toContain("if you're thirsty");
    expect(body).not.toMatch(/must|need to|should|goal|behind|missed|litre|liter|ml/);
  });
});
