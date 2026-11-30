import { describe, expect, it } from "vitest";
import {
  BODY_REGIONS,
  VIEW_BOX,
  effectiveSide,
  intensityWord,
  isMidline,
  viewsFor,
  type Shape,
} from "@/components/pulse/recovery/body-map-model";
import { PAIN_AREAS } from "@/modules/recovery/domain/pain";

const bounds = (s: Shape) =>
  s.t === "ellipse"
    ? { x0: s.cx - s.rx, x1: s.cx + s.rx, y0: s.cy - s.ry, y1: s.cy + s.ry }
    : { x0: s.x, x1: s.x + s.w, y0: s.y, y1: s.y + s.h };

describe("body map regions", () => {
  it("covers every pain area except 'other' on at least one view", () => {
    for (const area of PAIN_AREAS) {
      expect(viewsFor(area).length > 0, area).toBe(area !== "other");
    }
  });

  it("has no duplicate areas within a view and keeps shapes inside the viewBox", () => {
    for (const regions of Object.values(BODY_REGIONS)) {
      const areas = regions.map((r) => r.area);
      expect(new Set(areas).size).toBe(areas.length);
      for (const r of regions) {
        for (const s of r.shapes) {
          const b = bounds(s);
          expect(b.x0).toBeGreaterThanOrEqual(0);
          expect(b.y0).toBeGreaterThanOrEqual(0);
          expect(b.x1).toBeLessThanOrEqual(VIEW_BOX.w);
          expect(b.y1).toBeLessThanOrEqual(VIEW_BOX.h);
        }
      }
    }
  });
});

describe("effectiveSide", () => {
  it("forces midline areas to 'na'", () => {
    for (const a of ["neck", "upper_back", "lower_back", "other"] as const) {
      expect(isMidline(a)).toBe(true);
      expect(effectiveSide(a, "left")).toBe("na");
    }
  });
  it("keeps a chosen side for limb areas and null while unchosen", () => {
    expect(effectiveSide("knee", "right")).toBe("right");
    expect(effectiveSide("knee", null)).toBeNull();
    expect(effectiveSide("knee", "na")).toBeNull();
    expect(effectiveSide(null, "left")).toBe("left");
  });
});

describe("intensityWord", () => {
  it.each([
    [0, "none"],
    [3, "mild"],
    [5, "moderate"],
    [7, "strong"],
    [10, "severe"],
  ])("%i -> %s", (n, word) => expect(intensityWord(n)).toBe(word));
});
