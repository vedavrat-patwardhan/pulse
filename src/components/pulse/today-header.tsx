"use client";

import { PageHeader } from "@/components/page-header";
import { greetingIn } from "./greeting";
import { useNow } from "./use-now";

/**
 * Time-of-day greeting and today's date in the user's timezone. The server renders the real
 * greeting (from `serverNow`, the request time), so there is no "Today" placeholder to flash
 * away; the client clock takes over after hydration and only changes the text when the hour
 * band does.
 */
export function TodayHeader({ tz, serverNow }: { tz: string; serverNow: number }) {
  const now = useNow() ?? new Date(serverNow);
  const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: tz })
    .format(now)
    .replace(",", "");
  return <PageHeader title={greetingIn(now, tz)} description={date} />;
}
