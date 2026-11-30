"use client";

import { Alert } from "@/components/alert";
import { useSyncStatus } from "@/offline/hooks";

/** Shown on Today while the device is offline. */
export function OfflineBanner() {
  const status = useSyncStatus();
  if (status.kind !== "offline") return null;
  return (
    <Alert tone="info" title="You're offline." className="mb-6">
      Logging still works and will sync when you&apos;re back.
    </Alert>
  );
}
