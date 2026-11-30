/** Where an active session of a kind is shown. */
export function sessionHref(kind: string, id: string): string {
  if (kind === "run") return `/train/run/${id}`;
  if (kind === "yoga" || kind === "mobility" || kind === "breathwork") return `/train/mobility/${id}`;
  return `/train/session/${id}`;
}

export const KIND_LABEL: Record<string, string> = {
  gym: "Gym",
  run: "Run",
  yoga: "Yoga",
  mobility: "Mobility",
  breathwork: "Breathwork",
  rest: "Rest",
};
