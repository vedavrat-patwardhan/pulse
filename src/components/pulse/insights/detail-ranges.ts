// Not a client module: the server page reads these values, and a "use client" file only hands
// the server an opaque reference to its exports.
export const DETAIL_RANGES = [
  { value: "7d", label: "7d", days: 7 },
  { value: "30d", label: "30d", days: 30 },
  { value: "90d", label: "90d", days: 90 },
  { value: "1y", label: "1y", days: 365 },
] as const;
export type DetailRange = (typeof DETAIL_RANGES)[number]["value"];
