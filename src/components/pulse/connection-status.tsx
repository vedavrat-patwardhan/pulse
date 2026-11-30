"use client";

import { useSyncExternalStore } from "react";
import { Badge } from "@/components/badge";

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

/** Real network state only (navigator.onLine). Sync status arrives with Phase 7. */
export function ConnectionStatus({ className }: { className?: string }) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  return (
    <span role="status" className={className}>
      <Badge tone={online ? "success" : "warning"} dot size="sm">
        {online ? "Online" : "Offline"}
      </Badge>
    </span>
  );
}
