import { describe, expect, it } from "vitest";
import { InvalidTransitionError } from "@/lib/errors";
import { activeSeconds, canSessionTransition, transitionSession, type SessionState } from "@/modules/training/domain/session";

const t = (s: number) => new Date(Date.UTC(2026, 0, 5, 7, 0, s));
const base: SessionState = { status: "in_progress", startedAt: t(0), endedAt: null, pausedMs: 0, pausedAt: null };

describe("session state machine", () => {
  it("pauses and resumes, accumulating pausedMs", () => {
    const paused = { ...base, ...transitionSession("pause", base, t(60)) };
    expect(paused.pausedAt).toEqual(t(60));
    expect(canSessionTransition(paused, "pause")).toBe(false);
    const resumed = { ...paused, ...transitionSession("resume", paused, t(100)) };
    expect(resumed.pausedAt).toBeNull();
    expect(resumed.pausedMs).toBe(40_000);
  });
  it("finishing while paused folds the open pause in", () => {
    const paused = { ...base, pausedAt: t(60) };
    const done = { ...paused, ...transitionSession("finish", paused, t(120)) };
    expect(done).toMatchObject({ status: "completed", pausedAt: null, pausedMs: 60_000 });
    expect(activeSeconds(done, t(500))).toBe(60);
  });
  it("abandons from in_progress", () => {
    expect(transitionSession("abandon", base, t(30)).status).toBe("abandoned");
  });
  it("rejects invalid transitions", () => {
    expect(() => transitionSession("resume", base, t(5))).toThrow(InvalidTransitionError);
    const done: SessionState = { ...base, status: "completed", endedAt: t(100) };
    for (const a of ["pause", "resume", "finish", "abandon"] as const) {
      expect(() => transitionSession(a, done, t(200))).toThrow(InvalidTransitionError);
    }
  });
  it("counts active time excluding pauses", () => {
    expect(activeSeconds({ ...base, pausedMs: 30_000 }, t(100))).toBe(70);
    expect(activeSeconds({ ...base, pausedAt: t(50) }, t(100))).toBe(50);
  });
});
