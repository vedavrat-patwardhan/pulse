"use client";

import { useNow } from "./use-now";

/** "Mon 30 Nov" in the user's local time. Renders nothing until mounted on the client. */
export function LocalDate({ className }: { className?: string }) {
  const now = useNow();
  if (!now) return <span className={className} />;
  const text = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" })
    .format(now)
    .replace(",", "");
  return <span className={className}>{text}</span>;
}
