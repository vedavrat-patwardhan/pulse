import { describe, expect, it } from "vitest";
import { evaluatePainWarnings, filterRunGuardPain, type PainEntry } from "@/modules/recovery/domain/pain";

const NOW = new Date("2026-11-30T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
let n = 0;
const entry = (o: Partial<PainEntry> & { daysAgo: number }): PainEntry => ({
  id: `p${n++}`,
  bodyArea: "calf",
  side: "right",
  intensity: 3,
  affectsMovement: false,
  occurredAt: daysAgo(o.daysAgo),
  ...o,
});
const reasons = (e: PainEntry[]) => evaluatePainWarnings(e, NOW).map((w) => w.reason);

describe("pain warnings", () => {
  it("no entries, no warnings", () => expect(evaluatePainWarnings([], NOW)).toEqual([]));

  it("same area 3 times in 7 days", () => {
    expect(reasons([entry({ daysAgo: 1 }), entry({ daysAgo: 3 }), entry({ daysAgo: 5 })])).toEqual(["frequent"]);
    expect(reasons([entry({ daysAgo: 1 }), entry({ daysAgo: 3 })])).toEqual([]);
  });
  it("entries older than 7 days don't count", () => {
    expect(reasons([entry({ daysAgo: 1 }), entry({ daysAgo: 3 }), entry({ daysAgo: 8 })])).toEqual([]);
  });
  it("different areas are counted separately", () => {
    expect(reasons([entry({ daysAgo: 1 }), entry({ daysAgo: 2, bodyArea: "knee" }), entry({ daysAgo: 3, bodyArea: "hip" })])).toEqual([]);
  });
  it("intensity rising across the last 3 entries", () => {
    const rising = [entry({ daysAgo: 4, intensity: 2 }), entry({ daysAgo: 2, intensity: 3 }), entry({ daysAgo: 1, intensity: 5 })];
    expect(reasons(rising)).toContain("rising");
    const flat = [entry({ daysAgo: 4, intensity: 3 }), entry({ daysAgo: 2, intensity: 3 }), entry({ daysAgo: 1, intensity: 5 })];
    expect(reasons(flat)).not.toContain("rising");
    const falling = [entry({ daysAgo: 4, intensity: 5 }), entry({ daysAgo: 2, intensity: 4 }), entry({ daysAgo: 1, intensity: 2 })];
    expect(reasons(falling)).not.toContain("rising");
  });
  it("any intensity >= 7", () => {
    expect(reasons([entry({ daysAgo: 1, intensity: 7 })])).toEqual(["high_intensity"]);
    expect(reasons([entry({ daysAgo: 1, intensity: 6 })])).toEqual([]);
  });
  it("affects movement", () => {
    expect(reasons([entry({ daysAgo: 2, affectsMovement: true })])).toEqual(["affects_movement"]);
  });
  it("resolved entries are ignored", () => {
    expect(reasons([entry({ daysAgo: 1, intensity: 9, resolvedAt: daysAgo(0) })])).toEqual([]);
  });
  it("warnings carry area, shared side and calm, non-diagnostic copy", () => {
    const [w] = evaluatePainWarnings([entry({ daysAgo: 1, intensity: 8 })], NOW);
    expect(w).toMatchObject({ area: "calf", side: "right", reason: "high_intensity" });
    expect(w!.message).toMatch(/physiotherapist or doctor/);
    expect(w!.message).not.toMatch(/diagnos|injur|tear|strain|fracture/i);
    const mixed = evaluatePainWarnings([entry({ daysAgo: 1, side: "left", intensity: 8 }), entry({ daysAgo: 2, side: "right", intensity: 8 })], NOW);
    expect(mixed[0]!.side).toBe("both");
  });
});

describe("run guard filter", () => {
  it("keeps lower-leg areas from the last 7 days, unresolved", () => {
    const rows = [
      entry({ daysAgo: 1, bodyArea: "shin" }),
      entry({ daysAgo: 2, bodyArea: "knee" }),
      entry({ daysAgo: 2, bodyArea: "neck" }),
      entry({ daysAgo: 9, bodyArea: "calf" }),
      entry({ daysAgo: 1, bodyArea: "heel", resolvedAt: daysAgo(0) }),
      entry({ daysAgo: 1, bodyArea: "foot_arch" }),
    ];
    expect(filterRunGuardPain(rows, NOW).map((r) => r.bodyArea).sort()).toEqual(["foot_arch", "knee", "shin"]);
  });
});
