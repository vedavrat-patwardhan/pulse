import type { PainArea, PainSide } from "@/modules/recovery/domain/pain";

export type BodyView = "front" | "back";

/** Areas on the body's midline: no left/right, so the side is always "na". */
const MIDLINE: ReadonlySet<PainArea> = new Set<PainArea>(["neck", "upper_back", "lower_back", "other"]);

export function isMidline(area: PainArea): boolean {
  return MIDLINE.has(area);
}

/** The side a record gets: forced to "na" on the midline, otherwise whatever was chosen (null = not chosen yet). */
export function effectiveSide(area: PainArea | null, side: PainSide | null): PainSide | null {
  if (area && isMidline(area)) return "na";
  return side === "na" ? null : side;
}

export type Shape =
  | { t: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { t: "rect"; x: number; y: number; w: number; h: number; r: number };

export const VIEW_BOX = { w: 200, h: 400 } as const;

const mirror = (s: Shape): Shape =>
  s.t === "ellipse" ? { ...s, cx: VIEW_BOX.w - s.cx } : { ...s, x: VIEW_BOX.w - s.x - s.w };
const pair = (s: Shape): Shape[] => [s, mirror(s)];
const ell = (cx: number, cy: number, rx: number, ry: number): Shape => ({ t: "ellipse", cx, cy, rx, ry });
const rect = (x: number, y: number, w: number, h: number, r = 6): Shape => ({ t: "rect", x, y, w, h, r });

/** Decorative outline (not interactive), drawn under the regions. */
export const SILHOUETTE: Shape[] = [
  ell(100, 28, 17, 19),
  rect(70, 62, 60, 112, 18),
  ...pair(rect(48, 76, 16, 142, 8)),
  ...pair(ell(52, 230, 8, 11)),
  ...pair(rect(70, 184, 29, 196, 12)),
];

export type BodyRegion = { area: PainArea; shapes: Shape[] };

// Limb regions are drawn for both sides: the Left / Right control sets the side, not the tapped shape.
const neck: BodyRegion = { area: "neck", shapes: [rect(91, 44, 18, 16, 5)] };
const shoulder: BodyRegion = { area: "shoulder", shapes: pair(ell(66, 72, 16, 12)) };
const elbow: BodyRegion = { area: "elbow", shapes: pair(ell(52, 148, 9, 9)) };
const wrist: BodyRegion = { area: "wrist", shapes: pair(ell(48, 212, 8, 8)) };
const knee: BodyRegion = { area: "knee", shapes: pair(ell(84, 272, 11, 11)) };
const ankle: BodyRegion = { area: "ankle", shapes: pair(ell(82, 356, 8, 8)) };

export const BODY_REGIONS: Record<BodyView, BodyRegion[]> = {
  front: [
    neck,
    shoulder,
    elbow,
    wrist,
    { area: "hip", shapes: pair(ell(80, 172, 17, 14)) },
    { area: "quad", shapes: pair(rect(70, 192, 28, 66, 10)) },
    knee,
    { area: "shin", shapes: pair(rect(74, 288, 20, 58, 8)) },
    ankle,
    { area: "foot_arch", shapes: pair(ell(80, 380, 13, 8)) },
  ],
  back: [
    neck,
    shoulder,
    { area: "upper_back", shapes: [rect(76, 70, 48, 54, 8)] },
    { area: "lower_back", shapes: [rect(78, 128, 44, 34, 8)] },
    elbow,
    wrist,
    { area: "glute", shapes: pair(ell(84, 178, 18, 16)) },
    { area: "hamstring", shapes: pair(rect(70, 198, 28, 60, 10)) },
    knee,
    { area: "calf", shapes: pair(rect(72, 288, 24, 58, 10)) },
    ankle,
    { area: "heel", shapes: pair(ell(84, 380, 10, 8)) },
  ],
};

/** Views on which `area` can be tapped ("other" has no region). */
export function viewsFor(area: PainArea): BodyView[] {
  return (["front", "back"] as const).filter((v) => BODY_REGIONS[v].some((r) => r.area === area));
}

/** 0 none, 1-3 mild, 4-6 moderate, 7-8 strong, 9-10 severe. */
export function intensityWord(n: number): string {
  if (n <= 0) return "none";
  if (n <= 3) return "mild";
  if (n <= 6) return "moderate";
  if (n <= 8) return "strong";
  return "severe";
}
