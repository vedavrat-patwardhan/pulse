// Pure pain rules (docs/01 health-safety guardrails). Warnings are calm, never diagnostic.

export const PAIN_AREAS = [
  "neck", "shoulder", "upper_back", "lower_back", "elbow", "wrist", "hip", "glute", "hamstring",
  "quad", "knee", "shin", "calf", "ankle", "foot_arch", "heel", "other",
] as const;
export type PainArea = (typeof PAIN_AREAS)[number];

export const PAIN_AREA_LABEL: Record<PainArea, string> = {
  neck: "Neck", shoulder: "Shoulder", upper_back: "Upper back", lower_back: "Lower back", elbow: "Elbow",
  wrist: "Wrist", hip: "Hip", glute: "Glute", hamstring: "Hamstring", quad: "Quad", knee: "Knee",
  shin: "Shin", calf: "Calf", ankle: "Ankle", foot_arch: "Foot arch", heel: "Heel", other: "Other",
};

export type PainSide = "left" | "right" | "both" | "na";

export type PainEntry = {
  id: string;
  bodyArea: string;
  side: PainSide;
  /** 0-10 */
  intensity: number;
  occurredAt: Date;
  affectsMovement: boolean;
  resolvedAt?: Date | null;
};

export type PainWarningReason = "frequent" | "rising" | "high_intensity" | "affects_movement";

export type PainWarning = { area: string; side: PainSide; reason: PainWarningReason; message: string };

export const PAIN_WINDOW_DAYS = 7;
export const FREQUENT_COUNT = 3;
export const HIGH_INTENSITY = 7;
const DAY_MS = 86_400_000;

export function painAreaLabel(area: string): string {
  return PAIN_AREA_LABEL[area as PainArea] ?? area.replace(/_/g, " ");
}

const SEE_SOMEONE = "getting it checked by a physiotherapist or doctor if it continues";

const MESSAGES: Record<PainWarningReason, (label: string) => string> = {
  frequent: (l) =>
    `${l} discomfort has come up ${FREQUENT_COUNT} or more times this week. Consider easing the load on it and ${SEE_SOMEONE}.`,
  rising: (l) =>
    `${l} discomfort has been getting stronger over your last three entries. Consider easing the load on it and ${SEE_SOMEONE}.`,
  high_intensity: (l) =>
    `You logged ${l.toLowerCase()} pain at ${HIGH_INTENSITY}/10 or more. Consider resting or easing the load, and ${SEE_SOMEONE}.`,
  affects_movement: (l) =>
    `${l} discomfort is affecting how you move. Consider easing the load, and ${SEE_SOMEONE}.`,
};

/** Side shown on a warning: the shared side of the entries, else "both". */
function commonSide(entries: PainEntry[]): PainSide {
  const sides = new Set(entries.map((e) => e.side));
  return sides.size === 1 ? entries[0]!.side : "both";
}

/** Entries inside the 7-day window ending at `now`, unresolved only. */
export function recentUnresolved(entries: ReadonlyArray<PainEntry>, now: Date): PainEntry[] {
  const from = now.getTime() - PAIN_WINDOW_DAYS * DAY_MS;
  return entries.filter((e) => !e.resolvedAt && e.occurredAt.getTime() >= from && e.occurredAt.getTime() <= now.getTime());
}

/**
 * Evaluates every rule per body area over the last 7 days (resolved entries ignored):
 * 3+ entries for the area; intensity strictly rising over the last 3; any intensity >= 7;
 * any entry that affects movement. One warning per area and reason.
 */
export function evaluatePainWarnings(entries: ReadonlyArray<PainEntry>, now: Date): PainWarning[] {
  const byArea = new Map<string, PainEntry[]>();
  for (const e of recentUnresolved(entries, now)) {
    const list = byArea.get(e.bodyArea) ?? [];
    list.push(e);
    byArea.set(e.bodyArea, list);
  }
  const warnings: PainWarning[] = [];
  for (const [area, list] of byArea) {
    list.sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
    const label = painAreaLabel(area);
    const add = (reason: PainWarningReason, subset: PainEntry[]) =>
      warnings.push({ area, side: commonSide(subset), reason, message: MESSAGES[reason](label) });

    if (list.length >= FREQUENT_COUNT) add("frequent", list);
    const last3 = list.slice(-3);
    if (last3.length === 3 && last3[0]!.intensity < last3[1]!.intensity && last3[1]!.intensity < last3[2]!.intensity) {
      add("rising", last3);
    }
    const high = list.filter((e) => e.intensity >= HIGH_INTENSITY);
    if (high.length > 0) add("high_intensity", high);
    const moving = list.filter((e) => e.affectsMovement);
    if (moving.length > 0) add("affects_movement", moving);
  }
  return warnings;
}

/** Areas a run progression should respect (consumed by Training's run guard). */
export const RUN_GUARD_AREAS: ReadonlySet<string> = new Set(["shin", "calf", "foot_arch", "ankle", "heel", "knee"]);

export function filterRunGuardPain<T extends { bodyArea: string; occurredAt: Date; resolvedAt?: Date | null }>(
  entries: ReadonlyArray<T>,
  now: Date,
): T[] {
  const from = now.getTime() - PAIN_WINDOW_DAYS * DAY_MS;
  return entries.filter(
    (e) => RUN_GUARD_AREAS.has(e.bodyArea) && !e.resolvedAt && e.occurredAt.getTime() >= from && e.occurredAt.getTime() <= now.getTime(),
  );
}
