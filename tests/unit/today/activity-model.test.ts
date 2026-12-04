import { describe, expect, it } from "vitest";
import {
  applyOptimistic,
  collapseFinished,
  deltaLabel,
  deltaMinutes,
  durationLabel,
  elapsedMs,
  formatElapsed,
  reduceOptimistic,
  timeToMinute,
  weekStartOf,
  type ActivityView,
} from "@/components/pulse/today/activity-model";

const T0 = new Date("2026-11-30T06:00:00Z");
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

let n = 0;
const act = (over: Partial<ActivityView> = {}): ActivityView =>
  ({
    id: `a${++n}`,
    title: "Gym",
    category: "gym",
    status: "upcoming",
    plannedStartMinute: 360,
    plannedEndMinute: 420,
    isFixed: false,
    isOptional: false,
    sortOrder: 0,
    actualStartAt: null,
    actualEndAt: null,
    pausedMs: 0,
    actualDurationMin: null,
    durationOverridden: false,
    rescheduledCount: 0,
    version: 1,
    updatedAt: T0,
    ...over,
  }) as ActivityView;

describe("elapsedMs", () => {
  it("ticks from the wall clock minus paused time while in progress", () => {
    const a = act({ status: "in_progress", actualStartAt: T0, pausedMs: 60_000 });
    expect(elapsedMs(a, at(10).getTime())).toBe(9 * 60_000);
  });
  it("freezes a paused activity at its last update", () => {
    const a = act({ status: "paused", actualStartAt: T0, updatedAt: at(5) });
    expect(elapsedMs(a, at(30).getTime())).toBe(5 * 60_000);
  });
  it("uses start to end for completed work and null without a start", () => {
    expect(elapsedMs(act({ status: "completed", actualStartAt: T0, actualEndAt: at(20) }), at(99).getTime())).toBe(20 * 60_000);
    expect(elapsedMs(act(), 0)).toBeNull();
  });
});

describe("formatting", () => {
  it("formats elapsed time", () => {
    expect(formatElapsed(34 * 60_000 + 10_000)).toBe("0:34:10");
    expect(formatElapsed(3_725_000)).toBe("1:02:05");
    expect(formatElapsed(-5)).toBe("0:00:00");
  });
  it("formats durations", () => {
    expect(durationLabel(34)).toBe("34 min");
    expect(durationLabel(65)).toBe("1 h 05 min");
    expect(durationLabel(120)).toBe("2 h");
  });
  it("formats deltas", () => {
    expect(deltaLabel(8)).toBe("+8m");
    expect(deltaLabel(-3)).toBe("−3m");
    expect(deltaLabel(0)).toBe("on time");
  });
  it("parses HH:MM", () => {
    expect(timeToMinute("06:05")).toBe(365);
    expect(timeToMinute("24:00")).toBeNull();
    expect(timeToMinute(null)).toBeNull();
  });
  it("computes the start delta in the user's timezone", () => {
    // 06:08 in Asia/Kolkata is 00:38Z; planned 06:00 => +8
    const a = act({ actualStartAt: new Date("2026-11-30T00:38:00Z"), plannedStartMinute: 360 });
    expect(deltaMinutes(a, "2026-11-30", "Asia/Kolkata")).toBe(8);
    expect(deltaMinutes(act(), "2026-11-30", "Asia/Kolkata")).toBeNull();
  });
});

describe("applyOptimistic", () => {
  const now = at(30);
  it("starts, bumping the version", () => {
    const r = applyOptimistic(act(), { kind: "start" }, now);
    expect(r).toMatchObject({ status: "in_progress", actualStartAt: now, version: 2 });
  });
  it("accounts paused time on resume", () => {
    const paused = act({ status: "paused", actualStartAt: T0, updatedAt: at(10) });
    const r = applyOptimistic(paused, { kind: "resume" }, now);
    expect(r.status).toBe("in_progress");
    expect(r.pausedMs).toBe(20 * 60_000);
  });
  it("completes with a derived duration", () => {
    const running = act({ status: "in_progress", actualStartAt: T0 });
    const r = applyOptimistic(running, { kind: "complete" }, now);
    expect(r).toMatchObject({ status: "completed", actualEndAt: now, actualDurationMin: 30 });
  });
  it("completes now with the planned or given duration", () => {
    expect(applyOptimistic(act(), { kind: "completeNow" }, now).actualDurationMin).toBe(60);
    expect(applyOptimistic(act(), { kind: "completeNow", durationMin: 25 }, now).actualDurationMin).toBe(25);
  });
  it("completes an elapsed activity at its scheduled local time", () => {
    const a = act({ title: "Cooldown", plannedStartMinute: 445, plannedEndMinute: 465 });
    const action = { kind: "completeAsPlanned", date: "2026-12-04", tz: "Asia/Kolkata" } as const;
    const done = applyOptimistic(a, action, new Date("2026-12-04T03:00:00Z")); // 08:30 local
    expect(done).toMatchObject({
      status: "completed",
      actualStartAt: new Date("2026-12-04T01:55:00Z"),
      actualEndAt: new Date("2026-12-04T02:15:00Z"),
      actualDurationMin: 20,
      version: 2,
    });
    expect(applyOptimistic(done, action, new Date("2026-12-04T03:00:00Z"))).toBe(done);
  });
  it("waits for the scheduled end, including activities that finish the following day", () => {
    const a = act({ plannedStartMinute: 1430, plannedEndMinute: 1450 });
    const action = { kind: "completeAsPlanned", date: "2026-12-04", tz: "Asia/Kolkata" } as const;
    expect(applyOptimistic(a, action, new Date("2026-12-04T18:35:00Z"))).toBe(a);
    expect(applyOptimistic(a, action, new Date("2026-12-04T18:40:00Z")).actualDurationMin).toBe(20);
  });
  it("clears actuals on skip and reopen", () => {
    const done = act({ status: "completed", actualStartAt: T0, actualEndAt: at(5) });
    expect(applyOptimistic(done, { kind: "skip" }, now)).toMatchObject({ status: "skipped", actualStartAt: null });
    expect(applyOptimistic(done, { kind: "reopen" }, now)).toMatchObject({ status: "upcoming", actualEndAt: null });
  });
  it("reschedules and counts it", () => {
    const r = applyOptimistic(act(), { kind: "reschedule", startMinute: 375, endMinute: 435 }, now);
    expect(r).toMatchObject({ plannedStartMinute: 375, plannedEndMinute: 435, rescheduledCount: 1 });
  });
  it("removes a row", () => {
    const a = act();
    expect(reduceOptimistic([a], { id: a.id, action: { kind: "remove" } })).toEqual([]);
  });
});

describe("collapseFinished", () => {
  const done = (i: number) => act({ id: `d${i}`, status: "completed", plannedStartMinute: i });
  it("keeps the last three finished rows before the first pending one", () => {
    const list = [done(1), done(2), done(3), done(4), done(5), act({ id: "p", plannedStartMinute: 100 })];
    const { visible, hidden } = collapseFinished(list);
    expect(hidden.map((a) => a.id)).toEqual(["d1", "d2"]);
    expect(visible.map((a) => a.id)).toEqual(["d3", "d4", "d5", "p"]);
  });
  it("hides nothing at three or fewer and never hides work bands", () => {
    const work = act({ id: "w", category: "work", plannedStartMinute: 2 });
    const { hidden } = collapseFinished([done(1), work, done(3), done(4)]);
    expect(hidden).toEqual([]);
    const many = collapseFinished([done(1), work, done(3), done(4), done(5)]);
    expect(many.hidden.map((a) => a.id)).toEqual(["d1"]);
    expect(many.visible.some((a) => a.id === "w")).toBe(true);
  });
});

describe("weekStartOf", () => {
  it("returns the Monday on or before the date", () => {
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30"); // Monday
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30"); // Sunday
    expect(weekStartOf("2026-12-02")).toBe("2026-11-30");
  });
});
