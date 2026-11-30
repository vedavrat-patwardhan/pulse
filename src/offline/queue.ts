import type { OpEnvelope, OpResult } from "@/modules/sync/envelope";
import type { QueuedOp } from "./types";

export const BATCH_SIZE = 50;
export const MAX_ATTEMPTS = 8;
const BACKOFF_BASE_MS = 2_000;
const BACKOFF_CAP_MS = 5 * 60_000;

/** Send order: oldest first; the opId breaks ties so the order is stable. */
export function sortOps<T extends Pick<QueuedOp, "createdAt" | "opId">>(ops: readonly T[]): T[] {
  return [...ops].sort((a, b) => a.createdAt - b.createdAt || a.opId.localeCompare(b.opId));
}

/** Exponential backoff with jitter (75-125%), capped at 5 minutes. `attempts` is how many have failed so far. */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  const n = Math.max(1, attempts);
  const raw = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (n - 1));
  return Math.min(BACKOFF_CAP_MS, Math.round(raw * (0.75 + 0.5 * random())));
}

const ownedBy = (op: QueuedOp, userId: string | null) => op.userId === null || op.userId === userId;

/** Ops of another account: kept and shown with a warning, never sent. */
export const isForeign = (op: QueuedOp, userId: string | null) => userId !== null && op.userId !== null && op.userId !== userId;

/**
 * The next batch to send: this user's pending ops in createdAt order. It stops at the first op that is
 * still backing off, so a later op never overtakes an earlier one it may depend on.
 */
export function selectBatch(ops: readonly QueuedOp[], opts: { now: number; userId: string | null; size?: number }): QueuedOp[] {
  const batch: QueuedOp[] = [];
  for (const op of sortOps(ops)) {
    if (op.status !== "pending" || !ownedBy(op, opts.userId)) continue;
    if (op.nextAttemptAt > opts.now) break;
    batch.push(op);
    if (batch.length >= (opts.size ?? BATCH_SIZE)) break;
  }
  return batch;
}

/**
 * Reconciles the queue with the server-verified session user. On a different account than the one
 * recorded on this device, every unowned op is pinned to the previous account so it stays quarantined
 * (shown as "from another account", never sent). On a first sign-in, unowned ops are adopted.
 */
export function reconcileSession(
  ops: readonly QueuedOp[],
  storedUserId: string | null,
  sessionUserId: string,
): { mismatch: boolean; updates: QueuedOp[] } {
  if (storedUserId === sessionUserId) return { mismatch: false, updates: [] };
  if (storedUserId === null) {
    return { mismatch: false, updates: ops.filter((o) => o.userId === null).map((o) => ({ ...o, userId: sessionUserId })) };
  }
  return { mismatch: true, updates: ops.filter((o) => o.userId === null).map((o) => ({ ...o, userId: storedUserId })) };
}

export function toEnvelope(op: QueuedOp, deviceId: string): OpEnvelope {
  return {
    opId: op.opId,
    deviceId,
    entity: op.entity,
    kind: op.kind,
    name: op.name,
    payload: op.payload,
    ...(op.baseVersion !== undefined ? { baseVersion: op.baseVersion } : {}),
    createdAt: new Date(op.createdAt).toISOString(),
  };
}

/** Folds the server's per-op results into the queue: what to keep (updated) and what to drop. */
export function applyResults(
  sent: readonly QueuedOp[],
  results: readonly OpResult[],
  opts: { now: number; random?: () => number },
): { updates: QueuedOp[]; removals: string[]; applied: number; conflicts: number } {
  const byId = new Map(results.map((r) => [r.opId, r]));
  const updates: QueuedOp[] = [];
  const removals: string[] = [];
  let applied = 0;
  let conflicts = 0;
  for (const op of sent) {
    const r = byId.get(op.opId);
    if (!r || r.status === "retry") {
      updates.push(failAttempt(op, r ? "The server had a problem. Trying again." : "No answer for this change. Trying again.", opts));
    } else if (r.status === "applied") {
      removals.push(op.opId);
      applied++;
    } else if (r.status === "conflict") {
      // Safe on the server (Sync & offline > conflicts): nothing left to send from here.
      removals.push(op.opId);
      conflicts++;
    } else {
      updates.push({ ...op, status: "rejected", lastError: r.error, attempts: op.attempts + 1 });
    }
  }
  return { updates, removals, applied, conflicts };
}

/** One failed delivery: back off, or give up (status "failed", kept for a manual retry) after MAX_ATTEMPTS. */
export function failAttempt(op: QueuedOp, error: string, opts: { now: number; random?: () => number }): QueuedOp {
  const attempts = op.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) return { ...op, attempts, status: "failed", lastError: error };
  return { ...op, attempts, status: "pending", lastError: error, nextAttemptAt: opts.now + backoffMs(attempts, opts.random) };
}

/** Manual retry: back in the queue, immediately eligible. */
export const resetForRetry = (op: QueuedOp): QueuedOp => ({ ...op, status: "pending", attempts: 0, lastError: null, nextAttemptAt: 0 });
