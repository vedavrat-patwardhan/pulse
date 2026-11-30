import { describe, expect, it } from "vitest";
import {
  buildWeekEvents,
  clampItemTiming,
  describeEnd,
  eventTimes,
  isChronological,
  isMovable,
  minuteToTime,
  recurrenceSummary,
  resolveWeekStart,
  suggestNextStart,
  timeToMinute,
  toPlanDayView,
  weekStartOf,
  type PlanActivityView,
} from "@/components/pulse/plan/plan-logic";
import { plannedToInstant } from "@/lib/time";

const IST = "Asia/Kolkata";
const NY = "America/New_York";

const act = (over: Partial<PlanActivityView> = {}): PlanActivityView => ({
  id: "a1",
  title: "Gym",
  category: "gym",
  plannedStartMinute: 390,
  plannedEndMinute: 450,
  isFixed: false,
  status: "upcoming",
  version: 2,
  preview: false,
  ...over,
});

describe("week maths", () => {
  it("snaps to Monday or Sunday", () => {
    // 2026-12-02 is a Wednesday
    expect(weekStartOf("2026-12-02", 1)).toBe("2026-11-30");
    expect(weekStartOf("2026-11-30", 1)).toBe("2026-11-30");
    expect(weekStartOf("2026-12-06", 1)).toBe("2026-11-30");
    expect(weekStartOf("2026-12-02", 0)).toBe("2026-11-29");
    expect(weekStartOf("2026-11-29", 0)).toBe("2026-11-29");
  });

  it("uses today for a missing or invalid ?week", () => {
    expect(resolveWeekStart(undefined, "2026-12-02", 1)).toBe("2026-11-30");
    expect(resolveWeekStart("nonsense", "2026-12-02", 1)).toBe("2026-11-30");
    expect(resolveWeekStart("2026-02-30", "2026-12-02", 1)).toBe("2026-11-30");
    expect(resolveWeekStart("2027-01-06", "2026-12-02", 1)).toBe("2027-01-04");
  });
});

describe("recurrenceSummary", () => {
  it("words the recurrence", () => {
    expect(recurrenceSummary({ type: "daily" })).toBe("Every day");
    expect(recurrenceSummary({ type: "weekly", days: [5, 1, 3] })).toBe("Mon · Wed · Fri");
    expect(recurrenceSummary({ type: "weekly", days: [0, 6] })).toBe("Weekends");
    expect(recurrenceSummary({ type: "weekly", days: [1, 2, 3, 4, 5] })).toBe("Weekdays");
    expect(recurrenceSummary({ type: "weekly", days: [0, 1, 2, 3, 4, 5, 6] })).toBe("Every day");
    expect(recurrenceSummary({ type: "weekly", days: [0, 2] })).toBe("Tue · Sun");
    expect(recurrenceSummary({ type: "dates", dates: ["2026-12-19", "2026-12-12"] })).toBe("12 Dec · 19 Dec");
    expect(recurrenceSummary({ type: "dates", dates: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"] })).toBe("4 specific dates");
    expect(recurrenceSummary(null)).toBe("No schedule");
  });
});

describe("activity -> calendar event", () => {
  it("converts local date + minute to instants in the user tz", () => {
    const { events } = buildWeekEvents([{ localDate: "2026-12-01", planned: true, templateId: null, templateName: null, activities: [act()] }], IST);
    expect(events[0].start.toISOString()).toBe("2026-12-01T01:00:00.000Z"); // 06:30 IST
    expect(events[0].end.toISOString()).toBe("2026-12-01T02:00:00.000Z");
    expect(events[0].tone).toBe(1);
    expect(events[0].busy).toBe(false);
  });

  it("round-trips back to minutes, including a tz where the UTC date differs", () => {
    for (const tz of [IST, NY]) {
      const ev = { start: plannedToInstant("2026-12-01", 1320, tz), end: plannedToInstant("2026-12-01", 1380, tz) };
      expect(eventTimes(ev, tz)).toEqual({ date: "2026-12-01", startMinute: 1320, endMinute: 1380 });
    }
  });

  it("reports a different date when an event is dragged to another day", () => {
    const ev = { start: plannedToInstant("2026-12-03", 540, IST), end: plannedToInstant("2026-12-03", 600, IST) };
    expect(eventTimes(ev, IST).date).toBe("2026-12-03");
  });

  it("marks fixed, work, previews and started items as busy (not draggable)", () => {
    expect(isMovable(act())).toBe(true);
    expect(isMovable(act({ status: "paused" }))).toBe(true);
    expect(isMovable(act({ isFixed: true }))).toBe(false);
    expect(isMovable(act({ category: "work" }))).toBe(false);
    expect(isMovable(act({ preview: true, version: null }))).toBe(false);
    expect(isMovable(act({ status: "in_progress" }))).toBe(false);
    expect(isMovable(act({ status: "completed" }))).toBe(false);
  });

  it("keeps preview ids and versions out of the meta as non-movable", () => {
    const { events, meta } = buildWeekEvents(
      [{ localDate: "2026-12-02", planned: false, templateId: null, templateName: "Gym A", activities: [act({ id: "preview:2026-12-02:x", preview: true, version: null })] }],
      IST,
    );
    expect(events[0].busy).toBe(true);
    expect(meta.get("preview:2026-12-02:x")).toEqual({ date: "2026-12-02", version: null, movable: false });
  });

  it("flags finished and skipped activities in the title", () => {
    const { events } = buildWeekEvents(
      [{ localDate: "2026-12-01", planned: true, templateId: null, templateName: null, activities: [act({ id: "d", status: "completed" }), act({ id: "s", status: "skipped" })] }],
      IST,
    );
    expect(events[0].title).toBe("✓ Gym");
    expect(events[1].title).toBe("Gym (skipped)");
  });

  it("maps a WeekDay to a view", () => {
    const view = toPlanDayView({
      localDate: "2026-12-01",
      plan: { sourceTemplateId: "t1" },
      resolvedTemplateName: "Gym A",
      activities: [act()],
    });
    expect(view).toMatchObject({ planned: true, templateId: "t1", templateName: "Gym A" });
    expect(toPlanDayView({ localDate: "2026-12-02", plan: null, resolvedTemplateName: null, activities: [] }).planned).toBe(false);
  });
});

describe("template editor helpers", () => {
  it("converts minutes and clock times", () => {
    expect(minuteToTime(390)).toBe("06:30");
    expect(timeToMinute("06:30")).toBe(390);
    expect(timeToMinute("24:00")).toBeNull();
    expect(timeToMinute("nope")).toBeNull();
  });

  it("clamps timing to the schema and explains it", () => {
    expect(clampItemTiming(390, 30)).toEqual({ startMinute: 390, durationMin: 30, clamped: false });
    expect(clampItemTiming(390, 1)).toMatchObject({ durationMin: 5 });
    expect(clampItemTiming(1400, 5000)).toEqual({ startMinute: 1400, durationMin: 1479, clamped: true });
    expect(clampItemTiming(1380, 480)).toEqual({ startMinute: 1380, durationMin: 480, clamped: false });
  });

  it("describes where an item ends", () => {
    expect(describeEnd(390, 60)).toBe("Ends 07:30");
    expect(describeEnd(1350, 450)).toBe("Ends 06:00 the next day");
  });

  it("suggests the next start", () => {
    expect(suggestNextStart([])).toBe(540);
    expect(suggestNextStart([{ startMinute: 360, durationMin: 62 }])).toBe(425);
    expect(suggestNextStart([{ startMinute: 1400, durationMin: 30 }])).toBe(1409);
  });

  it("detects chronological order", () => {
    expect(isChronological([{ startMinute: 1 }, { startMinute: 1 }, { startMinute: 5 }])).toBe(true);
    expect(isChronological([{ startMinute: 5 }, { startMinute: 1 }])).toBe(false);
  });
});
