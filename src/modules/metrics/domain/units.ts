// Pure unit conversions. Canonical storage: kg and cm.

const LB_PER_KG = 2.2046226218;
const CM_PER_IN = 2.54;

export const round = (n: number, dp = 1) => {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};

export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;
export const cmToIn = (cm: number) => cm / CM_PER_IN;
export const inToCm = (inch: number) => inch * CM_PER_IN;

export type MassUnit = "kg" | "lb";
export type LengthUnit = "cm" | "in";

export function toKg(value: number, unit: MassUnit): number {
  return unit === "lb" ? lbToKg(value) : value;
}
export function fromKg(kg: number, unit: MassUnit): number {
  return unit === "lb" ? kgToLb(kg) : kg;
}
export function toCm(value: number, unit: LengthUnit): number {
  return unit === "in" ? inToCm(value) : value;
}
export function fromCm(cm: number, unit: LengthUnit): number {
  return unit === "in" ? cmToIn(cm) : cm;
}
