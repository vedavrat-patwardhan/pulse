"use client";

import { PageHeader } from "@/components/page-header";
import { greeting } from "./greeting";
import { useNow } from "./use-now";

/** Time-of-day greeting and today's date, both in the user's local time. */
export function TodayHeader() {
  const now = useNow();
  const date = now
    ? new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(now).replace(",", "")
    : undefined;
  return <PageHeader title={now ? greeting(now) : "Today"} description={date} />;
}
