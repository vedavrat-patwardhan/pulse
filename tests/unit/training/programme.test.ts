import { describe, expect, it } from "vitest";
import { EXERCISE_DEFAULTS } from "../../../prisma/seed/defaults/exercises";
import {
  adjustSets,
  buildProgramme,
  buildRunWeeks,
  DELOAD_WEEKS,
  TEMPLATES,
  weekNumberOn,
} from "@/modules/training/domain/programme";
import { runProgressionGuard } from "@/modules/training/domain/run";

describe("default programme", () => {
  const spec = buildProgramme();
  const slugs = new Set(EXERCISE_DEFAULTS.map((e) => e.slug));

  it("has 16 weeks in four phases with the deloads on 4, 8 and 12", () => {
    expect(spec.weekPlan).toHaveLength(16);
    expect(spec.phases.map((p) => [p.name, p.weekFrom, p.weekTo])).toEqual([
      ["Foundation", 1, 4],
      ["Build", 5, 8],
      ["Progress", 9, 12],
      ["Consolidate", 13, 16],
    ]);
    expect(spec.weekPlan.filter((w) => w.isDeload).map((w) => w.weekNumber)).toEqual([...DELOAD_WEEKS]);
    expect(spec.weekPlan[15]?.notes).toMatch(/assessment/i);
    for (const w of spec.weekPlan) expect(w.sessions).toHaveLength(7);
  });

  it("lightens gym weeks by about 30% in deload weeks", () => {
    const deload = spec.weekPlan[3]!.sessions.filter((s) => ["full_body_a", "full_body_b", "full_body_c"].includes(s.templateKey));
    expect(deload.every((s) => s.prescription?.volumeFactor === 0.7)).toBe(true);
    expect(adjustSets(3, 0.7)).toBe(2);
    expect(adjustSets(4, 0.7)).toBe(3);
    expect(adjustSets(2, 0.7)).toBe(2);
    expect(adjustSets(3, null)).toBe(3);
  });

  it("starts with 6 x (1:00 run / 2:00 walk) and 5 min warm-up and cool-down", () => {
    const w1 = buildRunWeeks()[0]!;
    expect(w1).toMatchObject({ reps: 6, runSec: 60, walkSec: 120, totalRunSec: 360 });
    expect(w1.prescription.blocks[0]).toEqual({ type: "warmup", sec: 300 });
    expect(w1.prescription.blocks[3]).toEqual({ type: "cooldown", sec: 300 });
  });

  it("never grows run time more than 10% over the last non-deload week; deloads reduce", () => {
    const weeks = buildRunWeeks();
    let base = weeks[0]!.totalRunSec;
    for (const w of weeks.slice(1)) {
      if (w.isDeload) {
        expect(w.totalRunSec).toBeLessThanOrEqual(base);
        continue;
      }
      expect(w.totalRunSec).toBeLessThanOrEqual(Math.floor(base * 1.1));
      expect(w.totalRunSec).toBeGreaterThanOrEqual(base);
      expect(runProgressionGuard({ lastWeeksRunSec: [base], proposedSec: w.totalRunSec, recentPain: [] }).allowed).toBe(true);
      base = w.totalRunSec;
    }
    expect(weeks[15]!.totalRunSec).toBeGreaterThan(weeks[0]!.totalRunSec * 2);
  });

  it("walk breaks shrink over the programme and there is no hard running", () => {
    const weeks = buildRunWeeks();
    expect(weeks[15]!.walkSec).toBeLessThan(weeks[0]!.walkSec);
    for (const w of weeks) {
      expect(w.prescription.blocks.every((b) => ["warmup", "run", "walk", "cooldown"].includes(b.type))).toBe(true);
    }
  });

  it("gym templates have 5-7 exercises, 2-4 sets and RPE 6-8", () => {
    for (const t of TEMPLATES.filter((x) => x.kind === "gym")) {
      expect(t.exercises.length).toBeGreaterThanOrEqual(5);
      expect(t.exercises.length).toBeLessThanOrEqual(7);
      for (const e of t.exercises) {
        expect(e.sets).toBeGreaterThanOrEqual(2);
        expect(e.sets).toBeLessThanOrEqual(4);
        expect(e.rpe).toBeGreaterThanOrEqual(6);
        expect(e.rpe).toBeLessThanOrEqual(8);
      }
    }
  });

  it("only references seeded exercises", () => {
    for (const t of TEMPLATES) {
      for (const slug of [...t.exercises.map((e) => e.slug), ...t.steps.map((s) => s.slug)]) expect(slugs.has(slug), slug).toBe(true);
    }
  });

  it("sizes the guided templates as asked", () => {
    const byKey = Object.fromEntries(TEMPLATES.map((t) => [t.key, t]));
    expect(byKey.morning_breathwork!.targetDurationMin).toBe(12);
    expect(byKey.morning_mobility!.targetDurationMin).toBe(18);
    expect(byKey.yoga_recovery!.targetDurationMin).toBeGreaterThanOrEqual(45);
    expect(byKey.yoga_recovery!.targetDurationMin).toBeLessThanOrEqual(60);
  });

  it("maps dates to programme weeks", () => {
    expect(weekNumberOn("2026-12-07", "2026-12-06", 16)).toBeNull();
    expect(weekNumberOn("2026-12-07", "2026-12-07", 16)).toBe(1);
    expect(weekNumberOn("2026-12-07", "2026-12-13", 16)).toBe(1);
    expect(weekNumberOn("2026-12-07", "2026-12-14", 16)).toBe(2);
    expect(weekNumberOn("2026-12-07", "2027-03-28", 16)).toBe(16);
    expect(weekNumberOn("2026-12-07", "2027-03-29", 16)).toBeNull();
  });
});

describe("exercise library defaults", () => {
  it("has ~70 uniquely slugged exercises across all kinds", () => {
    expect(EXERCISE_DEFAULTS.length).toBeGreaterThanOrEqual(65);
    expect(new Set(EXERCISE_DEFAULTS.map((e) => e.slug)).size).toBe(EXERCISE_DEFAULTS.length);
    for (const kind of ["strength", "cardio", "asana", "mobility", "stretch", "breathwork"]) {
      expect(EXERCISE_DEFAULTS.some((e) => e.kind === kind), kind).toBe(true);
    }
  });
  it("includes no breath-retention practices; breathwork carries a gentle caution", () => {
    const banned = /kumbhaka|kapalabhati|bhastrika|wim hof|hold your breath for|breath retention|retention/i;
    for (const e of EXERCISE_DEFAULTS) {
      expect(`${e.slug} ${e.name}`).not.toMatch(banned);
      if (e.kind === "breathwork" && e.slug !== "box-breathing-short") expect(e.ins).not.toMatch(/\bhold (for|your breath)\b/i);
    }
    for (const e of EXERCISE_DEFAULTS.filter((x) => x.kind === "breathwork")) expect(e.caut).toBeTruthy();
  });
  it("no breathwork template step has holds", () => {
    for (const t of TEMPLATES.filter((x) => x.kind === "breathwork" || x.kind === "yoga")) {
      for (const s of t.steps) if (s.pacing) expect(Object.keys(s.pacing).sort()).toEqual(["inSec", "outSec"]);
      expect(t.steps.some((s) => s.slug === "box-breathing-short")).toBe(false);
    }
  });
});
