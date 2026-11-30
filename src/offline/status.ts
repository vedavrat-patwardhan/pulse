import { isForeign } from "./queue";
import type { QueuedOp, SyncStatus } from "./types";

export const INITIAL_STATUS: SyncStatus = {
  kind: "synced",
  pending: 0,
  failed: 0,
  foreign: 0,
  lastSyncAt: null,
  syncing: false,
  persistent: true,
  authRequired: false,
};

/** Pure: queue + connectivity -> what the pill shows. */
export function computeStatus(input: {
  online: boolean;
  ops: readonly QueuedOp[];
  userId: string | null;
  lastSyncAt: number | null;
  syncing: boolean;
  persistent: boolean;
  authRequired: boolean;
}): SyncStatus {
  let pending = 0;
  let failed = 0;
  let foreign = 0;
  for (const op of input.ops) {
    if (isForeign(op, input.userId)) foreign++;
    else if (op.status === "pending" || op.status === "inflight") pending++;
    else if (op.status === "failed" || op.status === "rejected" || op.status === "conflict") failed++;
  }
  const kind: SyncStatus["kind"] = !input.online
    ? "offline"
    : failed > 0 || input.authRequired
      ? "failed"
      : pending > 0
        ? "pending"
        : "synced";
  return {
    kind,
    pending,
    failed,
    foreign,
    lastSyncAt: input.lastSyncAt,
    syncing: input.syncing,
    persistent: input.persistent,
    authRequired: input.authRequired,
  };
}

const clock = (ms: number) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));

/** "Synced 07:42", "Pending · 3", "Offline · 3 pending", "Sync failed · Retry". */
export function statusLabel(s: SyncStatus): string {
  switch (s.kind) {
    case "synced":
      return s.lastSyncAt ? `Synced ${clock(s.lastSyncAt)}` : "Synced";
    case "pending":
      return `Pending · ${s.pending}`;
    case "offline":
      return s.pending > 0 ? `Offline · ${s.pending} pending` : "Offline";
    case "failed":
      return "Sync failed · Retry";
  }
}
