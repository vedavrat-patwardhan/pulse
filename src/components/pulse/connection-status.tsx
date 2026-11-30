"use client";

import { SyncStatusPill } from "./sync/sync-status-pill";

/** The shell's connection pill: shows real sync status and links to /me/sync. */
export function ConnectionStatus({ className }: { className?: string }) {
  return <SyncStatusPill className={className} />;
}
