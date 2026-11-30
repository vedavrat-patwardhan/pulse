import type { Macros } from "@/modules/nutrition/domain/nutrition";

const nf0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

export const fmt0 = (n: number) => nf0.format(n);
export const fmt1 = (n: number) => nf1.format(n);
export const fmtQty = (n: number) => (Math.abs(n - Math.round(n)) < 0.005 ? nf0.format(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
export const ESTIMATE_HINT = "≈ estimate: this food's values are approximate (home cooking varies).";

export function macroLine(m: Macros): string {
  return `${fmt0(m.kcal)} kcal · P ${fmt0(m.proteinG)} g · C ${fmt0(m.carbsG)} g · F ${fmt0(m.fatG)} g`;
}

/** 570 -> "09:30" */
export function clock(minute: number): string {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function timeOfDay(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(iso));
}

export const UNIT_LABEL: Record<string, string> = { g: "g", ml: "ml", piece: "pc", serving: "serving" };
