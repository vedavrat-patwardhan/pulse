import { createHmac } from "node:crypto";
import { getCronSecret } from "@/lib/env";
import { deleteAccessLogsBefore, deleteWindowsBefore, insertAccessLog } from "../infrastructure/access-repository";

export const ACCESS_LOG_RETENTION_DAYS = 90;
/** Share of requests that also purge old rows. */
export const PURGE_PROBABILITY = 0.01;

/**
 * HMAC key for IP hashes, derived from CRON_SECRET with a fixed label so the secret itself is never used
 * as a key directly. Null when the secret is not configured: then no IP hash is stored at all.
 */
function ipHashKey(): Buffer | null {
  try {
    return createHmac("sha256", getCronSecret()).update("pulse:api-access-log:ip-hash:v1").digest();
  } catch {
    return null;
  }
}

/** First address in X-Forwarded-For (the client as seen by the proxy), else X-Real-IP. */
export function clientIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || null;
}

/** Keyed hash of the address. The raw IP is never stored or logged. */
export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const key = ipHashKey();
  return key ? createHmac("sha256", key).update(ip).digest("hex") : null;
}

export async function logAccess(entry: { userId: string; tokenId: string; route: string; status: number; headers: Headers }): Promise<void> {
  await insertAccessLog({
    userId: entry.userId,
    tokenId: entry.tokenId,
    route: entry.route,
    status: entry.status,
    ipHash: hashIp(clientIp(entry.headers)),
  });
}

/** Deletes access logs older than 90 days and rate-limit windows older than two days. */
export async function purgeOldAccessLogs(now: Date = new Date()): Promise<{ logs: number; windows: number }> {
  const [logs, windows] = await Promise.all([
    deleteAccessLogsBefore(new Date(now.getTime() - ACCESS_LOG_RETENTION_DAYS * 86_400_000)),
    deleteWindowsBefore(new Date(now.getTime() - 2 * 86_400_000)),
  ]);
  return { logs: logs.count, windows: windows.count };
}
