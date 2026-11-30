import { describe, expect, it } from "vitest";
import { InvalidTransitionError } from "@/lib/errors";
import { pickDriftPrompt, resolveOverdueTransition } from "@/modules/day/domain/overdue";
import type { TransitionActivity } from "@/modules/day/domain/status";

const act = (over: Partial<TransitionActivity> = {}): TransitionActivity => ({
  status: "upcoming",
  plannedStartMinute: 480,
  plannedEndMinute: 540,
  actualStartAt: null,
  actualEndAt: null,
  pausedMs: 0,
  actualDurationMin: null,
  durationOverridden: false,
  rescheduledCount: 0,
  ...over,
});

describe("pickDriftPrompt", () => {
  it("offers a shift for a modest drift only", () => {
    expect(pickDriftPrompt({ drift: 10, overdueCount: 1 })).toBeNull();
    expect(pickDriftPrompt({ drift: 11, overdueCount: 1 })).toBe("shift");
    expect(pickDriftPrompt({ drift: 120, overdueCount: 2 })).toBe("shift");
  });

  it("switches to catch-up when the drift is huge and there is something to review", () => {
    expect(pickDriftPrompt({ drift: 121, overdueCount: 1 })).toBe("catch-up");
    expect(pickDriftPrompt({ drift: 495, overdueCount: 4 })).toBe("catch-up");
  });

  it("switches to catch-up at three overdue activities, whatever the drift", () => {
    expect(pickDriftPrompt({ drift: 30, overdueCount: 3 })).toBe("catch-up");
    expect(pickDriftPrompt({ drift: 0, overdueCount: 5 })).toBe("catch-up");
  });

  it("stays quiet for a huge drift with nothing to review, and for an on-time day", () => {
    expect(pickDriftPrompt({ drift: 300, overdueCount: 0 })).toBeNull();
    expect(pickDriftPrompt({ drift: 0, overdueCount: 0 })).toBeNull();
  });
});

describe("resolveOverdueTransition", () => {
  const now = new Date("2026-12-01T10:00:00.000Z");
  const dayStart = new Date("2026-11-30T18:30:00.000Z");

  it("done completes with the planned duration, ending now", () => {
    const { patch, event } = resolveOverdueTransition("done", act(), { now, dayStart });
    expect(patch.status).toBe("completed");
    expect(patch.actualDurationMin).toBe(60);
    expect(patch.actualEndAt).toEqual(now);
    expect(patch.actualStartAt).toEqual(new Date(now.getTime() - 60 * 60_000));
    expect(event.type).toBe("completed");
  });

  it("skip skips and clears actuals", () => {
    const { patch, event } = resolveOverdueTransition("skip", act(), { now, dayStart });
    expect(patch.status).toBe("skipped");
    expect(patch.actualStartAt).toBeNull();
    expect(event.type).toBe("skipped");
  });

  it("refuses an activity that is not in a state that allows it", () => {
    expect(() => resolveOverdueTransition("done", act({ status: "completed" }), { now, dayStart })).toThrow(
      InvalidTransitionError,
    );
    expect(() => resolveOverdueTransition("skip", act({ status: "skipped" }), { now, dayStart })).toThrow(
      InvalidTransitionError,
    );
  });
});
