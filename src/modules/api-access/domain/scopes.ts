export const API_SCOPES = [
  "read:summary",
  "read:daily",
  "read:training",
  "read:nutrition",
  "read:measurements",
  "read:reports",
] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export type RouteScope = ApiScope | "wear:workout" | "wear:reminders" | "wear:record";

export const SCOPE_LABELS: Record<ApiScope, { label: string; description: string }> = {
  "read:summary": { label: "Summaries", description: "Daily totals and averages over a range." },
  "read:daily": { label: "Daily view", description: "One day in full: plan, meals, water, sleep, check-in, steps, training, pain." },
  "read:training": { label: "Training", description: "Sessions with sets and intervals, and personal records." },
  "read:nutrition": { label: "Nutrition", description: "Daily nutrition totals and meals." },
  "read:measurements": { label: "Body", description: "Body metrics and measurements." },
  "read:reports": { label: "Reports", description: "Weekly reports." },
};

export function isScope(value: string): value is ApiScope {
  return (API_SCOPES as readonly string[]).includes(value);
}

/** A token may call a route when it holds the route's scope. */
export function hasScope(granted: readonly string[], required: RouteScope): boolean {
  return granted.includes(required);
}
