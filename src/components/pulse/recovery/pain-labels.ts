import { PAIN_TRIGGERS, PAIN_TYPES } from "@/modules/recovery/schemas";

export const DISCLAIMER = "PULSE is a personal wellness tool, not medical advice.";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const TYPE_LABEL: Record<(typeof PAIN_TYPES)[number], string> = {
  sharp: "Sharp",
  dull: "Dull",
  ache: "Ache",
  burning: "Burning",
  tightness: "Tightness",
  tingling: "Tingling",
  other: "Other",
};

export const TRIGGER_LABEL: Record<(typeof PAIN_TRIGGERS)[number], string> = {
  run: "Running",
  gym: "Gym",
  yoga: "Yoga",
  sitting: "Sitting",
  walking: "Walking",
  other: "Other",
};

export const TYPE_OPTIONS = PAIN_TYPES.map((v) => ({ value: v, label: TYPE_LABEL[v] }));
export const TRIGGER_OPTIONS = [
  { value: "", label: "None" },
  ...PAIN_TRIGGERS.map((v) => ({ value: v, label: TRIGGER_LABEL[v] })),
];

export const typeLabel = (v: string) => (v in TYPE_LABEL ? TYPE_LABEL[v as keyof typeof TYPE_LABEL] : cap(v));
export const triggerLabel = (v: string) => (v in TRIGGER_LABEL ? TRIGGER_LABEL[v as keyof typeof TRIGGER_LABEL] : cap(v));

export const SIDE_LABEL = { left: "Left", right: "Right", both: "Both sides", na: "" } as const;

/** Value for an `<input type="datetime-local">` in the device's timezone. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
