import { createHash } from "node:crypto";

/** A stable UUID (v5-shaped) derived from a base id and a key, so a retried request writes the same row ids. */
export function derivedId(base: string, key: string): string {
  const h = createHash("sha256").update(`${base}:${key}`).digest();
  h[6] = ((h[6] as number) & 0x0f) | 0x50;
  h[8] = ((h[8] as number) & 0x3f) | 0x80;
  const hex = h.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
