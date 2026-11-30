import { createHash } from "node:crypto";

/** Deterministic UUID for the `index`th row of a batch, so replaying a batch is idempotent. */
export function deriveId(seed: string, index: number): string {
  const h = createHash("sha1").update(`${seed}:${index}`).digest("hex");
  const variant = ((parseInt(h.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(18, 20)}-${h.slice(20, 32)}`;
}
