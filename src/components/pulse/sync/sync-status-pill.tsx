"use client";

import Link from "next/link";
import { Badge, type BadgeTone } from "@/components/badge";
import { useSyncEngineRunner, useSyncStatus } from "@/offline/hooks";
import { statusLabel } from "@/offline/status";
import type { SyncStatus } from "@/offline/types";

const TONE: Record<SyncStatus["kind"], BadgeTone> = {
  synced: "success",
  pending: "primary",
  offline: "warning",
  failed: "danger",
};

/**
 * The connection pill: real sync state (Synced · Pending · Offline · Sync failed). It also starts the
 * sync triggers (online, focus, interval) while mounted; they are ref-counted, so mounting it twice is fine.
 */
export function SyncStatusPill({ className }: { className?: string }) {
  useSyncEngineRunner();
  const status = useSyncStatus();
  const label = statusLabel(status);
  return (
    <Link
      href="/me/sync"
      aria-label={`${label}. Open sync details`}
      className={`rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring ${className ?? ""}`}
    >
      <span role="status" aria-live="polite">
        <Badge tone={TONE[status.kind]} dot={status.syncing ? "pulse" : true} size="sm" suppressHydrationWarning>
          {label}
        </Badge>
      </span>
    </Link>
  );
}
