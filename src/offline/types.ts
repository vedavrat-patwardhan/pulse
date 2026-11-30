import type { OpName } from "@/modules/sync/envelope";

export type OpStatus = "pending" | "inflight" | "failed" | "conflict" | "rejected";

/** One queued mutation in the browser (the Dexie `ops` row). */
export type QueuedOp = {
  /** Client-generated uuid; the server records it so a replay never applies twice. */
  opId: string;
  name: OpName;
  entity: string;
  kind: "create" | "update" | "delete" | "action";
  payload: Record<string, unknown>;
  baseVersion?: number;
  /** ms since epoch; defines send order. */
  createdAt: number;
  /** Who was signed in when it was queued. null until the first identity check. */
  userId: string | null;
  attempts: number;
  status: OpStatus;
  lastError: string | null;
  /** ms since epoch; the op is not sent before this (backoff). */
  nextAttemptAt: number;
};

/** Which persistent keys live in the `meta` table. */
export type MetaKey = "deviceId" | "lastSyncAt" | "userId" | "discarded";

export type SyncStatus = {
  kind: "synced" | "pending" | "offline" | "failed";
  /** Ops waiting to be sent (pending + inflight) for the signed-in user. */
  pending: number;
  /** Ops that need attention: rejected or out of retries. */
  failed: number;
  /** Ops queued by a different account: kept, never sent. */
  foreign: number;
  lastSyncAt: number | null;
  syncing: boolean;
  /** false when IndexedDB is unavailable and the queue lives in memory only. */
  persistent: boolean;
  /** The server says the session ended: sign in again to sync. */
  authRequired: boolean;
};
