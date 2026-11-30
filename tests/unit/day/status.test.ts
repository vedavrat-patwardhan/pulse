import { describe, expect, it } from "vitest";
import { InvalidInputError, InvalidTransitionError } from "@/lib/errors";
import {
  allowedActions,
  canTransition,
  reschedule,
  transition,
  type ActivityStatus,
  type TransitionActivity,
} from "@/modules/day/domain/status";

const t = (iso: string) => new Date(`2026-12-01T${iso}:00.000Z`);

const act = (over: Partial<TransitionActivity> = {}): TransitionActivity => ({
  status: "upcoming",
  plannedStartMinute: 570,
  plannedEndMinute: 600,
  actualStartAt: null,
  actualEndAt: null,
  pausedMs: 0,
  actualDurationMin: null,
  durationOverridden: false,
  rescheduledCount: 0,
  ...over,
});

describe("allowed transitions", () => {
  const matrix: Record<string, ActivityStatus[]> = {
    start: ["upcoming"],
    pause: ["in_progress"],
    resume: ["paused"],
    complete: ["in_progress", "paused"],
    completeNow: ["upcoming"],
    skip: ["upcoming", "in_progress", "paused"],
    reopen: ["completed", "skipped"],
  };
  const all: ActivityStatus[] = ["upcoming", "in_progress", "paused", "completed", "skipped"];

  it("matches the documented state machine", () => {
    for (const [action, from] of Object.entries(matrix)) {
      for (const status of all) {
        expect(canTransition(status, action as never), `${action} from ${status}`).toBe(from.includes(status));
      }
    }
  });

  it("throws InvalidTransitionError from a disallowed status", () => {
    expect(() => transition("start", act({ status: "completed" }), { now: t("09:00") })).toThrow(
      InvalidTransitionError,
    );
    expect(() => transition("pause", act(), { now: t("09:00") })).toThrow(InvalidTransitionError);
    expect(() => transition("reopen", act(), { now: t("09:00") })).toThrow(InvalidTransitionError);
  });

  it("allowedActions lists what the UI may offer", () => {
    expect(allowedActions("upcoming").sort()).toEqual(["completeNow", "skip", "start"]);
    expect(allowedActions("completed")).toEqual(["reopen"]);
  });
});

describe("start / pause / resume / complete", () => {
  it("start sets in_progress and the actual start", () => {
    const { patch, event } = transition("start", act(), { now: t("09:31") });
    expect(patch).toMatchObject({ status: "in_progress", actualStartAt: t("09:31"), actualEndAt: null });
    expect(event.type).toBe("started");
  });

  it("start -> complete derives the duration", () => {
    const started = act({ status: "in_progress", actualStartAt: t("09:30") });
    const { patch, event } = transition("complete", started, { now: t("10:05") });
    expect(patch).toMatchObject({ status: "completed", actualEndAt: t("10:05"), actualDurationMin: 35 });
    expect(event.type).toBe("completed");
  });

  it("pause records the pause start in the event payload", () => {
    const { patch, event } = transition("pause", act({ status: "in_progress", actualStartAt: t("09:30") }), {
      now: t("09:40"),
    });
    expect(patch.status).toBe("paused");
    expect(event).toMatchObject({ type: "paused", payload: { pausedAt: t("09:40").toISOString() } });
  });

  it("resume accumulates paused time", () => {
    const paused = act({ status: "paused", actualStartAt: t("09:30"), pausedMs: 60_000 });
    const { patch } = transition("resume", paused, { now: t("09:50"), pausedAt: t("09:40") });
    expect(patch).toMatchObject({ status: "in_progress", pausedMs: 60_000 + 10 * 60_000 });
  });

  it("start -> pause -> resume -> complete excludes the pause from the duration", () => {
    let a = act();
    a = { ...a, ...transition("start", a, { now: t("09:00") }).patch } as TransitionActivity;
    a = { ...a, ...transition("pause", a, { now: t("09:20") }).patch } as TransitionActivity;
    a = { ...a, ...transition("resume", a, { now: t("09:30"), pausedAt: t("09:20") }).patch } as TransitionActivity;
    const done = transition("complete", a, { now: t("10:00") });
    expect(done.patch.pausedMs).toBe(10 * 60_000);
    expect(done.patch.actualDurationMin).toBe(50); // 60 min wall clock - 10 min paused
  });

  it("completing straight from paused counts the open pause", () => {
    const paused = act({ status: "paused", actualStartAt: t("09:00") });
    const { patch } = transition("complete", paused, { now: t("10:00"), pausedAt: t("09:30") });
    expect(patch.pausedMs).toBe(30 * 60_000);
    expect(patch.actualDurationMin).toBe(30);
  });

  it("a manually overridden duration is kept on complete", () => {
    const started = act({
      status: "in_progress",
      actualStartAt: t("09:00"),
      durationOverridden: true,
      actualDurationMin: 20,
    });
    const { patch } = transition("complete", started, { now: t("10:00") });
    expect("actualDurationMin" in patch).toBe(false);
  });
});

describe("completeNow", () => {
  it("defaults to the planned duration", () => {
    const { patch } = transition("completeNow", act(), { now: t("10:00") }); // planned 30 min
    expect(patch).toMatchObject({
      status: "completed",
      actualStartAt: t("09:30"),
      actualEndAt: t("10:00"),
      actualDurationMin: 30,
    });
  });

  it("uses an explicit duration", () => {
    const { patch } = transition("completeNow", act(), { now: t("10:00"), durationMin: 10 });
    expect(patch).toMatchObject({ actualStartAt: t("09:50"), actualDurationMin: 10 });
  });

  it("clamps the start to the plan day's start", () => {
    const dayStart = t("00:00");
    const { patch } = transition("completeNow", act(), { now: t("00:10"), durationMin: 60, dayStart });
    expect(patch.actualStartAt).toEqual(dayStart);
    expect(patch.actualDurationMin).toBe(10);
  });

  it("never puts the start after now when the plan day is in the future", () => {
    const { patch } = transition("completeNow", act(), { now: t("10:00"), durationMin: 5, dayStart: t("23:00") });
    expect(patch.actualStartAt).toEqual(t("09:55"));
    expect(patch.actualEndAt).toEqual(t("10:00"));
  });

  it("rejects a non-positive duration", () => {
    expect(() => transition("completeNow", act(), { now: t("10:00"), durationMin: 0 })).toThrow(InvalidInputError);
  });
});

describe("skip / reopen", () => {
  it("skip from upcoming, in_progress and paused clears actuals", () => {
    for (const status of ["upcoming", "in_progress", "paused"] as const) {
      const { patch, event } = transition("skip", act({ status, actualStartAt: t("09:00") }), {
        now: t("10:00"),
        reason: "ill",
      });
      expect(patch).toMatchObject({ status: "skipped", actualStartAt: null, actualEndAt: null, pausedMs: 0 });
      expect(event).toMatchObject({ type: "skipped", payload: { reason: "ill" } });
    }
  });

  it("reopen returns completed/skipped to upcoming with cleared actuals", () => {
    for (const status of ["completed", "skipped"] as const) {
      const { patch, event } = transition(
        "reopen",
        act({ status, actualStartAt: t("09:00"), actualEndAt: t("10:00"), actualDurationMin: 60, pausedMs: 5 }),
        { now: t("11:00") },
      );
      expect(patch).toMatchObject({
        status: "upcoming",
        actualStartAt: null,
        actualEndAt: null,
        pausedMs: 0,
        actualDurationMin: null,
        durationOverridden: false,
      });
      expect(event.type).toBe("reopened");
    }
  });
});

describe("reschedule", () => {
  it("is allowed when upcoming or paused and bumps rescheduledCount", () => {
    for (const status of ["upcoming", "paused"] as const) {
      const { patch, event } = reschedule(act({ status, rescheduledCount: 1 }), {
        startMinute: 600,
        endMinute: 630,
        reason: "overran",
        now: t("09:00"),
      });
      expect(patch).toEqual({ plannedStartMinute: 600, plannedEndMinute: 630, rescheduledCount: 2 });
      expect(event).toMatchObject({
        type: "rescheduled",
        fromStartMinute: 570,
        toStartMinute: 600,
        fromEndMinute: 600,
        toEndMinute: 630,
        reason: "overran",
      });
    }
  });

  it("is refused in other statuses", () => {
    for (const status of ["in_progress", "completed", "skipped"] as const) {
      expect(() =>
        reschedule(act({ status }), { startMinute: 600, endMinute: 630, reason: "manual", now: t("09:00") }),
      ).toThrow(InvalidTransitionError);
    }
  });

  it("validates the new window", () => {
    const input = { reason: "manual" as const, now: t("09:00") };
    expect(() => reschedule(act(), { ...input, startMinute: 600, endMinute: 600 })).toThrow(InvalidInputError);
    expect(() => reschedule(act(), { ...input, startMinute: -1, endMinute: 10 })).toThrow(InvalidInputError);
    expect(() => reschedule(act(), { ...input, startMinute: 10, endMinute: 3000 })).toThrow(InvalidInputError);
  });
});

describe("explicit `now` (client-captured time)", () => {
  it("stamps start, pause accounting and completion from the given instants", () => {
    const started = transition("start", act(), { now: t("09:00") });
    expect(started.patch.actualStartAt).toEqual(t("09:00"));
    expect(started.event.at).toEqual(t("09:00"));

    const running = act({ status: "in_progress", actualStartAt: t("09:00") });
    const paused = transition("pause", running, { now: t("09:10") });
    expect(paused.event.at).toEqual(t("09:10"));

    const pausedAct = act({ status: "paused", actualStartAt: t("09:00") });
    const resumed = transition("resume", pausedAct, { now: t("09:25"), pausedAt: t("09:10") });
    expect(resumed.patch.pausedMs).toBe(15 * 60_000);

    const done = transition("complete", act({ status: "in_progress", actualStartAt: t("09:00"), pausedMs: 15 * 60_000 }), {
      now: t("09:45"),
    });
    expect(done.patch.actualEndAt).toEqual(t("09:45"));
    expect(done.patch.actualDurationMin).toBe(30);
    expect(done.event.at).toEqual(t("09:45"));
  });

  it("completeNow ends at the given instant", () => {
    const r = transition("completeNow", act(), { now: t("08:30"), durationMin: 20 });
    expect(r.patch.actualEndAt).toEqual(t("08:30"));
    expect(r.patch.actualStartAt).toEqual(t("08:10"));
  });
});
