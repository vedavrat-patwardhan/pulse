import { formatMinute } from "@/lib/time";
import { bedMinuteFrom, hhmmToMinutes, minutesToHHMM } from "../onboarding/form-model";
import { formatBand } from "../sleep/sleep-logic";
import { formatCount } from "./date-label";

// Pure logic for the Me screen: summaries and the targets form model.

export const TARGET_FIELDS = [
  "kcalTarget", "proteinMinG", "proteinMaxG", "fatMinG", "fatMaxG", "fibreTargetG", "waterTargetMl",
  "stepsTarget", "sleepTargetMinMin", "sleepTargetMaxMin", "wakeMinute", "bedMinute",
] as const;
export type TargetKey = (typeof TARGET_FIELDS)[number];
export type TargetValues = Record<TargetKey, number | null>;

const range = (min: number | null, max: number | null, unit: string): string | null => {
  if (min != null && max != null) return min === max ? `${formatCount(min)} ${unit}` : `${formatCount(min)}–${formatCount(max)} ${unit}`;
  if (min != null) return `at least ${formatCount(min)} ${unit}`;
  if (max != null) return `up to ${formatCount(max)} ${unit}`;
  return null;
};

/** "2,200 kcal · P 130–145 g" for the Targets row; "Not set" when nothing is. */
export function targetsSummary(t: TargetValues): string {
  const parts: string[] = [];
  if (t.kcalTarget != null) parts.push(`${formatCount(t.kcalTarget)} kcal`);
  const protein = range(t.proteinMinG, t.proteinMaxG, "g");
  if (protein) parts.push(`P ${protein}`);
  if (parts.length === 0 && t.stepsTarget != null) parts.push(`${formatCount(t.stepsTarget)} steps`);
  return parts.length === 0 ? "Not set" : parts.join(" · ");
}

/** "wake 05:00 · bed 22:00 · target 7h 30m–8h" (only the parts that are set). */
export function sleepRowSummary(t: Pick<TargetValues, "wakeMinute" | "bedMinute" | "sleepTargetMinMin" | "sleepTargetMaxMin">): string {
  const parts: string[] = [];
  if (t.wakeMinute != null) parts.push(`wake ${formatMinute(t.wakeMinute)}`);
  if (t.bedMinute != null) parts.push(`bed ${formatMinute(t.bedMinute)}`);
  const band = formatBand(t.sleepTargetMinMin, t.sleepTargetMaxMin);
  if (band) parts.push(`target ${band}`);
  return parts.length === 0 ? "Log and review your nights" : parts.join(" · ");
}

export const stepsRowSummary = (target: number | null) => (target == null ? "Log your daily count" : `Target ${formatCount(target)} a day`);

/** "Sam · 26 · 174 cm", skipping whatever isn't known. */
export function profileLine(p: { displayName: string | null; age: number | null; heightCm: number | null }): string {
  const parts = [p.displayName?.trim() || "Your profile"];
  if (p.age !== null) parts.push(String(p.age));
  if (p.heightCm != null) parts.push(`${Math.round(p.heightCm * 10) / 10} cm`);
  return parts.join(" · ");
}

// ---------------------------------------------------------------- targets form

/** Every field is text so an empty box means "not set" (null), never 0. Sleep targets are hours; wake/bed are "HH:MM". */
export type TargetsDraft = Record<TargetKey, string>;

const hoursText = (minutes: number | null) => (minutes == null ? "" : String(Math.round((minutes / 60) * 100) / 100));
const numText = (n: number | null) => (n == null ? "" : String(n));

export function draftFromTargets(t: TargetValues): TargetsDraft {
  return {
    kcalTarget: numText(t.kcalTarget),
    proteinMinG: numText(t.proteinMinG),
    proteinMaxG: numText(t.proteinMaxG),
    fatMinG: numText(t.fatMinG),
    fatMaxG: numText(t.fatMaxG),
    fibreTargetG: numText(t.fibreTargetG),
    waterTargetMl: numText(t.waterTargetMl),
    stepsTarget: numText(t.stepsTarget),
    sleepTargetMinMin: hoursText(t.sleepTargetMinMin),
    sleepTargetMaxMin: hoursText(t.sleepTargetMaxMin),
    wakeMinute: t.wakeMinute == null ? "" : minutesToHHMM(t.wakeMinute),
    bedMinute: t.bedMinute == null ? "" : minutesToHHMM(t.bedMinute),
  };
}

const LABEL: Record<TargetKey, string> = {
  kcalTarget: "Calories",
  proteinMinG: "Protein minimum",
  proteinMaxG: "Protein maximum",
  fatMinG: "Fat minimum",
  fatMaxG: "Fat maximum",
  fibreTargetG: "Fibre",
  waterTargetMl: "Water",
  stepsTarget: "Steps",
  sleepTargetMinMin: "Sleep minimum",
  sleepTargetMaxMin: "Sleep maximum",
  wakeMinute: "Wake time",
  bedMinute: "Bedtime",
};
export const targetLabel = (k: TargetKey) => LABEL[k];

const LIMIT: Partial<Record<TargetKey, number>> = { kcalTarget: 10000 };

export type ParsedTargets = { ok: true; targets: TargetValues } | { ok: false; field: TargetKey; error: string };

export function parseTargetsDraft(d: TargetsDraft): ParsedTargets {
  const out = {} as TargetValues;
  for (const key of TARGET_FIELDS) {
    const raw = d[key].trim();
    if (key === "wakeMinute" || key === "bedMinute") {
      out[key] = raw === "" ? null : hhmmToMinutes(raw);
      if (raw !== "" && out[key] === null) return { ok: false, field: key, error: `${LABEL[key]}: use a time like 22:30.` };
      continue;
    }
    if (raw === "") {
      out[key] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return { ok: false, field: key, error: `${LABEL[key]}: enter a number of 0 or more.` };
    if (key === "sleepTargetMinMin" || key === "sleepTargetMaxMin") {
      if (n > 24) return { ok: false, field: key, error: `${LABEL[key]}: can't be more than 24 hours.` };
      out[key] = Math.round(n * 60);
    } else {
      const value = Math.round(n);
      if (value > (LIMIT[key] ?? 10_000_000)) return { ok: false, field: key, error: `${LABEL[key]}: that's higher than allowed.` };
      out[key] = value;
    }
  }
  const pairs: [TargetKey, TargetKey, string][] = [
    ["proteinMinG", "proteinMaxG", "Protein"],
    ["fatMinG", "fatMaxG", "Fat"],
    ["sleepTargetMinMin", "sleepTargetMaxMin", "Sleep"],
  ];
  for (const [lo, hi, name] of pairs) {
    const a = out[lo];
    const b = out[hi];
    if (a != null && b != null && a > b) return { ok: false, field: lo, error: `${name}: the minimum can't be above the maximum.` };
  }
  // Same convention as onboarding: a bedtime earlier on the clock than the wake time is after midnight.
  if (out.bedMinute != null) out.bedMinute = bedMinuteFrom(out.wakeMinute, out.bedMinute);
  return { ok: true, targets: out };
}
