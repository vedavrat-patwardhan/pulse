import { describe, expect, it } from "vitest";
import {
  defaultShiftAnchor,
  detectDrift,
  planShift,
  type ShiftActivity,
} from "@/modules/day/domain/shift";

let n = 0;
const a = (over: Partial<ShiftActivity> & { start: number; end: number }): ShiftActivity => {
  const { start, end, ...rest } = over;
  return {
    id: `a${++n}`,
    category: "custom",
    status: "upcoming",
    plannedStartMinute: start,
    plannedEndMinute: end,
    isFixed: false,
    isOptional: false,
    ...rest,
  };
};
const h = (hh: number, mm = 0) => hh * 60 + mm;

/** A morning shaped like the gym-day template (work + sleep fixed). */
function day() {
  return {
    wake: a({ id: "wake", category: "wake", start: h(5), end: h(5, 5), isFixed: true, status: "completed" }),
    mobility: a({ id: "mobility", category: "mobility", start: h(5, 52), end: h(6, 10) }),
    gym: a({ id: "gym", category: "gym", start: h(6, 10), end: h(7, 25) }),
    cool: a({ id: "cool", start: h(7, 25), end: h(7, 45) }),
    breakfast: a({ id: "breakfast", category: "meal", start: h(9, 30), end: h(10) }),
    work: a({ id: "work", category: "work", start: h(10), end: h(13, 30), isFixed: true }),
    lunch: a({ id: "lunch", category: "meal", start: h(13, 30), end: h(14) }),
    snack: a({ id: "snack", category: "meal", start: h(16), end: h(16, 15) }),
    dinner: a({ id: "dinner", category: "meal", start: h(17, 45), end: h(18, 30) }),
    sleep: a({ id: "sleep", category: "sleep", start: h(22), end: h(22, 5), isFixed: true }),
  };
}
const list = (d: ReturnType<typeof day>) => Object.values(d);

describe("planShift", () => {
  it("moves later items by delta and keeps their durations", () => {
    const d = day();
    const r = planShift({ activities: list(d), anchorMinute: h(6, 10), deltaMin: 20 });
    const gym = r.moves.find((m) => m.id === "gym")!;
    expect(gym).toMatchObject({ fromStart: h(6, 10), toStart: h(6, 30), toEnd: h(7, 45) });
    for (const m of r.moves) expect(m.toEnd - m.toStart).toBe(m.fromEnd - m.fromStart);
  });

  it("never moves fixed, wake, sleep, completed or pre-anchor items, and reports locked ones", () => {
    const d = day();
    const r = planShift({ activities: list(d), anchorMinute: h(6, 10), deltaMin: 20 });
    const moved = new Set(r.moves.map((m) => m.id));
    for (const id of ["wake", "work", "sleep", "mobility"]) expect(moved.has(id), id).toBe(false);
    expect(r.locked).toEqual(["work", "sleep"]);
  });

  it("does not move in_progress items", () => {
    const d = day();
    d.gym.status = "in_progress";
    const r = planShift({ activities: list(d), anchorMinute: h(6, 10), deltaMin: 20 });
    expect(r.moves.some((m) => m.id === "gym")).toBe(false);
  });

  it("ignores work blocks for collisions: a snack may sit inside work", () => {
    const d = day();
    const r = planShift({ activities: list(d), anchorMinute: h(14), deltaMin: 15 });
    const snack = r.moves.find((m) => m.id === "snack")!;
    expect(snack).toMatchObject({ toStart: h(16, 15), toEnd: h(16, 30) });
  });

  it("pushes an item past a fixed non-background item instead of overlapping it", () => {
    const meeting = a({ id: "meeting", category: "custom", start: h(9, 45), end: h(10, 30), isFixed: true });
    const x = a({ id: "x", category: "meal", start: h(9, 30), end: h(10) });
    const r = planShift({ activities: [meeting, x], anchorMinute: h(9), deltaMin: 20 });
    expect(r.moves).toEqual([{ id: "x", fromStart: h(9, 30), fromEnd: h(10), toStart: h(10, 30), toEnd: h(11) }]);
    expect(r.locked).toEqual(["meeting"]);
  });

  it("never creates overlaps among non-background items", () => {
    for (const delta of [-30, 15, 45, 120, 300]) {
      const d = day();
      const r = planShift({ activities: list(d), anchorMinute: h(6, 10), deltaMin: delta });
      const unfit = new Set(r.unfit.map((u) => u.id));
      const final = list(d)
        .filter((x) => x.category !== "work" && !unfit.has(x.id) && x.status !== "completed")
        .map((x) => {
          const m = r.moves.find((mv) => mv.id === x.id);
          return { id: x.id, s: m?.toStart ?? x.plannedStartMinute, e: m?.toEnd ?? x.plannedEndMinute };
        })
        .sort((p, q) => p.s - q.s);
      for (let i = 1; i < final.length; i++) {
        expect(final[i].s, `delta ${delta}: ${final[i - 1].id} vs ${final[i].id}`).toBeGreaterThanOrEqual(final[i - 1].e);
      }
    }
  });

  it("flags items that no longer fit and never moves or drops them", () => {
    const d = day();
    const r = planShift({ activities: list(d), anchorMinute: h(17), deltaMin: 4 * 60 });
    expect(r.unfit.map((u) => u.id)).toEqual(["dinner"]);
    expect(r.unfit[0].reason).toMatch(/sleep/i);
    expect(r.moves.some((m) => m.id === "dinner")).toBe(false);
    expect(r.moves.length + r.unfit.length).toBe(1);
  });

  it("flags items that would run past the end of the day (no sleep marker)", () => {
    const x = a({ id: "x", start: h(23), end: h(23, 30) });
    const r = planShift({ activities: [x], anchorMinute: h(22), deltaMin: 60 });
    expect(r.unfit).toEqual([{ id: "x", reason: expect.stringMatching(/end of the day/i), suggestSkip: false }]);
    expect(r.moves).toEqual([]);
  });

  it("suggests skipping optional items that don't fit", () => {
    const x = a({ id: "x", start: h(23), end: h(23, 30), isOptional: true });
    const r = planShift({ activities: [x], anchorMinute: h(22), deltaMin: 60 });
    expect(r.unfit[0]).toMatchObject({ id: "x", suggestSkip: true });
  });

  it("supports a negative delta but never earlier than the anchor", () => {
    const x = a({ id: "x", start: h(9), end: h(9, 30) });
    const y = a({ id: "y", start: h(9, 30), end: h(10) });
    const r = planShift({ activities: [x, y], anchorMinute: h(8, 45), deltaMin: -60 });
    expect(r.moves).toEqual([
      { id: "x", fromStart: h(9), fromEnd: h(9, 30), toStart: h(8, 45), toEnd: h(9, 15) },
      { id: "y", fromStart: h(9, 30), fromEnd: h(10), toStart: h(9, 15), toEnd: h(9, 45) },
    ]);
  });

  it("is idempotent on delta 0", () => {
    const d = day();
    const r = planShift({ activities: list(d), anchorMinute: 0, deltaMin: 0 });
    expect(r.moves).toEqual([]);
    expect(r.unfit).toEqual([]);
    expect(r.locked).toEqual(["work", "sleep"]);
  });

  it("applying a plan then shifting back restores the original times", () => {
    const d = day();
    const fwd = planShift({ activities: list(d), anchorMinute: h(6, 10), deltaMin: 15 });
    const moved = list(d).map((x) => {
      const m = fwd.moves.find((mv) => mv.id === x.id);
      return m ? { ...x, plannedStartMinute: m.toStart, plannedEndMinute: m.toEnd } : x;
    });
    const back = planShift({ activities: moved, anchorMinute: h(6, 10), deltaMin: -15 });
    const restored = moved.map((x) => {
      const m = back.moves.find((mv) => mv.id === x.id);
      return m ? { ...x, plannedStartMinute: m.toStart } : x;
    });
    expect(restored.find((x) => x.id === "gym")!.plannedStartMinute).toBe(h(6, 10));
  });

  it("an empty day plans nothing", () => {
    expect(planShift({ activities: [], anchorMinute: 0, deltaMin: 30 })).toEqual({ moves: [], locked: [], unfit: [] });
  });
});

describe("defaultShiftAnchor", () => {
  it("is now when nothing is late", () => {
    const d = day();
    expect(defaultShiftAnchor(list(d), h(5, 30))).toBe(h(5, 30));
  });
  it("reaches back to the earliest late shiftable item, ignoring work/fixed", () => {
    const d = day();
    expect(defaultShiftAnchor(list(d), h(11))).toBe(h(5, 52));
  });
});

describe("detectDrift", () => {
  it("is 0 on time or with nothing to do", () => {
    expect(detectDrift({ activities: [], nowMinute: h(8) })).toBe(0);
    expect(detectDrift({ activities: list(day()), nowMinute: h(5, 30) })).toBe(0);
  });

  it("measures an in-progress overrun", () => {
    const d = day();
    d.mobility.status = "completed";
    d.gym.status = "in_progress";
    expect(detectDrift({ activities: list(d), nowMinute: h(7, 45) })).toBe(20);
  });

  it("measures lateness of the first late upcoming item", () => {
    const d = day();
    d.mobility.status = "completed";
    d.gym.status = "completed";
    // cooldown (07:25) is the first upcoming; now 07:50 -> 25 min late
    expect(detectDrift({ activities: list(d), nowMinute: h(7, 50) })).toBe(25);
  });

  it("takes the larger of overrun and lateness", () => {
    const x = a({ id: "x", status: "in_progress", start: h(6), end: h(6, 30) });
    const y = a({ id: "y", start: h(6, 30), end: h(7) });
    expect(detectDrift({ activities: [x, y], nowMinute: h(6, 50) })).toBe(20);
  });

  it("does not count work, sleep or optional items", () => {
    const d = day();
    for (const k of ["mobility", "gym", "cool", "breakfast", "lunch", "snack", "dinner"] as const) {
      d[k].status = "completed";
    }
    expect(detectDrift({ activities: list(d), nowMinute: h(23) })).toBe(0);
    const opt = a({ id: "o", start: h(7), end: h(7, 5), isOptional: true });
    expect(detectDrift({ activities: [opt], nowMinute: h(9) })).toBe(0);
  });
});
