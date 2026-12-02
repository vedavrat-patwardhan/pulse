"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { PageHeader } from "@/components/page-header";
import { addDays, isLocalDate, weekdayOf } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import { TodayHeader } from "../today-header";
import { useNow } from "../use-now";
import { DayNav } from "./day-nav";
import type { TodayPayload } from "./load-today";
import { longDateLabel } from "./activity-model";
import { UpcomingTimeline } from "./timeline-workout";
import { TodayView } from "./today-view";

const CACHE_LIMIT = 12;
const FRESH_MS = 60_000;

async function getDate(date: string): Promise<TodayPayload> {
  const response = await fetch(`/api/today?date=${date}`, { cache: "no-store" });
  if (!response.ok || response.redirected) throw new Error("Date unavailable");
  const payload = await response.json() as TodayPayload;
  if (payload.kind === "day") {
    return {
      ...payload,
      activities: payload.activities.map((activity) => ({
        ...activity,
        actualStartAt: activity.actualStartAt ? new Date(activity.actualStartAt) : null,
        actualEndAt: activity.actualEndAt ? new Date(activity.actualEndAt) : null,
        createdAt: new Date(activity.createdAt),
        updatedAt: new Date(activity.updatedAt),
        deletedAt: activity.deletedAt ? new Date(activity.deletedAt) : null,
      })),
    };
  }
  return payload;
}

function seed(initial: TodayPayload) {
  return { initial, days: new Map([[initial.date, initial]]) };
}

export function TodayScreen({ initial, prefetched }: {
  initial: TodayPayload;
  prefetched?: { date: string; payload: Promise<TodayPayload | null> };
}) {
  const requested = useSearchParams().get("date");
  const now = useNow();
  const today = now ? todayIn(initial.tz, now) : initial.today;
  const date = isLocalDate(requested) ? requested : today;
  const [cache, setCache] = useState(() => seed(initial));
  const [visible, setVisible] = useState(initial);
  const [failedDate, setFailedDate] = useState<string>();
  const requests = useRef(new Map<string, Promise<TodayPayload>>());

  if (cache.initial !== initial) setCache(seed(initial));
  const cachedDay = cache.initial === initial ? cache.days.get(date) : undefined;
  const available = cachedDay?.today === today ? cachedDay : undefined;
  if (available && available !== visible) setVisible(available);

  const load = useCallback((day: string) => {
    const key = `${initial.serverNow}:${day}`;
    let request = requests.current.get(key);
    if (!request) {
      const fromPage = day === prefetched?.date ? prefetched.payload : null;
      request = Promise.resolve(fromPage)
        .then((payload) => payload && Date.now() - payload.serverNow < FRESH_MS ? payload : getDate(day))
        .then((payload) => {
          setCache((previous) => {
            if (previous.initial !== initial) return previous;
            const days = new Map(previous.days);
            days.delete(day);
            days.set(day, payload);
            while (days.size > CACHE_LIMIT) days.delete(days.keys().next().value!);
            return { initial, days };
          });
          return payload;
        })
        .finally(() => requests.current.delete(key));
      requests.current.set(key, request);
    }
    return request;
  }, [initial, prefetched, setCache]);

  const lastLoaded = available?.serverNow;
  useEffect(() => {
    if (lastLoaded && Date.now() - lastLoaded < FRESH_MS) return;
    let active = true;
    void load(date).catch(() => { if (active) setFailedDate(date); });
    return () => { active = false; };
  }, [date, lastLoaded, load]);

  const previous = addDays(date, -1);
  const weekIndex = (weekdayOf(date) + 6) % 7;
  const warmPrevious = available?.kind === "day" && available.weekPct[weekIndex - 1] != null;
  const warmEarlier = available?.kind === "day" && available.weekPct[weekIndex - 2] != null;
  const ready = available !== undefined;
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const next = addDays(date < today ? today : date, 1);
    const timer = window.setTimeout(async () => {
      const nearby = [next];
      if (warmPrevious) nearby.push(previous);
      nearby.push(addDays(next, 1));
      if (warmEarlier) nearby.push(addDays(previous, -1));
      for (const day of nearby) {
        if (!active) break;
        const cached = cache.days.get(day);
        if (!cached || Date.now() - cached.serverNow >= FRESH_MS) await load(day).catch(() => undefined);
      }
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [cache.days, date, load, previous, ready, today, warmEarlier, warmPrevious]);

  function select(day: string) {
    if (!isLocalDate(day) || day === date) return;
    setFailedDate(undefined);
    window.history.pushState(null, "", day === today ? "/today" : `/today?date=${day}`);
  }

  const payload = available ?? visible;
  const pending = available === undefined;
  return (
    <div className="py-4 md:py-6">
      {date === today
        ? <TodayHeader tz={initial.tz} serverNow={initial.serverNow} />
        : <PageHeader title={longDateLabel(date)} description={date > today ? "Upcoming day" : "Past day"} />}
      <div className="sticky top-0 z-[21]">
        <DayNav date={date} today={today} onSelect={select} />
        {pending && (
          <div className="absolute inset-x-0 top-full z-10 flex min-h-11 items-center gap-3 rounded-lg border border-border bg-background px-3 text-sm">
            {failedDate === date ? (
              <>
                <span role="alert">Couldn’t load {longDateLabel(date)}.</span>
                <Button size="sm" onClick={() => { setFailedDate(undefined); void load(date).catch(() => setFailedDate(date)); }}>Try again</Button>
              </>
            ) : <span role="status">Loading {longDateLabel(date)}…</span>}
          </div>
        )}
      </div>
      <div className="relative mt-5 [overflow-anchor:none]">
        <div aria-busy={pending} inert={pending} className={pending ? "opacity-30" : undefined}>
          {payload.kind === "preview"
            ? <UpcomingTimeline key={payload.date} {...payload} />
            : <TodayView key={payload.date} {...payload} onSelectDate={select} />}
        </div>
      </div>
    </div>
  );
}
