"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { toast } from "@/components/toast-stack";
import { getEngine, startSync } from "./client";
import { INITIAL_STATUS } from "./status";
import type { EngineSnapshot } from "./engine";
import type { QueuedOp, SyncStatus } from "./types";

const SERVER_SNAPSHOT: EngineSnapshot = { ops: [], status: INITIAL_STATUS, deviceId: null, userId: null, ready: false };

export function useSyncSnapshot(): EngineSnapshot {
  return useSyncExternalStore(
    (cb) => getEngine().subscribe(cb),
    () => getEngine().getSnapshot(),
    () => SERVER_SNAPSHOT,
  );
}

export function useSyncStatus(): SyncStatus {
  return useSyncSnapshot().status;
}

/** Starts the sync triggers while mounted and refreshes the current route after a successful flush. */
export function useSyncEngineRunner() {
  const router = useRouter();
  useEffect(
    () =>
      startSync({
        onSynced: () => router.refresh(),
        onConflicts: (n) =>
          toast(`${n} ${n === 1 ? "change was" : "changes were"} saved separately because it changed elsewhere. Review in Me › Sync & offline.`, {
            type: "warning",
          }),
      }),
    [router],
  );
}

/** Queued (not yet synced) ops of this user, optionally narrowed by name. For optimistic overlays. */
export function usePendingOps(match?: (op: QueuedOp) => boolean): QueuedOp[] {
  const { ops, userId } = useSyncSnapshot();
  return useMemo(
    () =>
      ops
        .filter((o) => (o.status === "pending" || o.status === "inflight") && (o.userId === null || o.userId === userId) && (!match || match(o)))
        .sort((a, b) => a.createdAt - b.createdAt || a.opId.localeCompare(b.opId)),
    // `match` is expected to be a module-level function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ops, userId],
  );
}
