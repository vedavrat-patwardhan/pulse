"use client";

import { ChevronRight, Moon, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { SegmentedControl } from "@/components/segmented-control";
import { formatMinute } from "@/lib/time";
import type { SleepNight, SleepTargets } from "@/modules/sleep";
import { averageDuration, formatDuration, sleepConsistency } from "@/modules/sleep/domain/sleep";
import { shortDate } from "../me/date-label";
import { SleepChart } from "./sleep-chart";
import {
  RANGE_OPTIONS,
  averageLine,
  awakeningsLabel,
  chartPoints,
  consistencyLines,
  formatBand,
  lastDays,
  pickLastNight,
  plannedLine,
  targetVerdict,
  type RangeDays,
  type SleepDay,
} from "./sleep-logic";
import { SleepSheet } from "./sleep-sheet";

const BTN = "min-h-11";
const LABEL = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

type SheetState = { open: boolean; wakeDate: string; night: SleepNight | null };

function LastNight({ pick, targets, onLog, onEdit }: {
  pick: ReturnType<typeof pickLastNight>;
  targets: SleepTargets;
  onLog: () => void;
  onEdit: (night: SleepNight) => void;
}) {
  const band = formatBand(targets.targetMinMin, targets.targetMaxMin);

  if (!pick?.day.night) {
    return (
      <EmptyState
        scene="chart"
        title="No sleep logged yet"
        description="Log last night's sleep to see your duration, consistency and how you compare with your target."
        action={
          <Button variant="primary" className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={onLog}>
            Log last night
          </Button>
        }
      />
    );
  }

  const { day, isToday } = pick;
  const night = day.night as SleepNight;
  const verdict = targetVerdict(night.durationMin, day.vsTarget, targets.targetMinMin, targets.targetMaxMin);
  const planned = plannedLine(day.plannedVsActual);
  const details = [
    night.onsetMinute !== null ? `Fell asleep about ${formatMinute(night.onsetMinute)}` : null,
    awakeningsLabel(night.awakenings),
    night.quality !== null ? `Quality ${night.quality}/5` : "Quality not rated",
  ].filter((s): s is string => s !== null);

  return (
    <div>
      <p className={LABEL}>{isToday ? "Last night" : `Latest logged · ${shortDate(day.date)}`}</p>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="font-display text-5xl tabular-nums leading-none">{formatDuration(night.durationMin)}</p>
        {verdict && <Badge tone={verdict.good ? "success" : "warning"}>{verdict.text}</Badge>}
      </div>
      {band && <p className="mt-1.5 text-[13px] text-muted-foreground">Target {band}</p>}
      <p className="mt-3 text-[15px] tabular-nums">
        {formatMinute(night.bedtimeMinute)} bed <span aria-hidden>→</span>
        <span className="sr-only">to</span> {formatMinute(night.wakeMinute)} wake
      </p>
      <p className="mt-1 text-[13.5px] text-muted-foreground">{details.join(" · ")}</p>
      {planned && <p className="mt-1 text-[13px] text-muted-foreground">{planned}</p>}
      {night.notes && <p className="mt-2 text-[13.5px] text-foreground/80">{night.notes}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" className={BTN} icon={<Pencil aria-hidden className="size-4" />} onClick={() => onEdit(night)}>
          Edit
        </Button>
        {!isToday && (
          <Button variant="primary" className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={onLog}>
            Log last night
          </Button>
        )}
      </div>
    </div>
  );
}

export function SleepView({ today, days, targets }: { today: string; days: SleepDay[]; targets: SleepTargets }) {
  const [range, setRange] = useState<RangeDays>(7);
  const [sheet, setSheet] = useState<SheetState>({ open: false, wakeDate: today, night: null });

  const inRange = useMemo(() => lastDays(days, range), [days, range]);
  const points = useMemo(() => chartPoints(inRange, range), [inRange, range]);
  const nights = inRange.map((d) => d.night);
  const avg = averageDuration(nights);
  const consistency = sleepConsistency(nights);
  const lines = consistencyLines(consistency);
  const pick = pickLastNight(days, today);
  const knownNights = useMemo(() => Object.fromEntries(days.filter((d) => d.night).map((d) => [d.date, d.night as SleepNight])), [days]);
  const band = formatBand(targets.targetMinMin, targets.targetMaxMin);

  const openNew = () => setSheet({ open: true, wakeDate: today, night: null });
  const openEdit = (night: SleepNight) => setSheet({ open: true, wakeDate: night.wakeDate, night });

  return (
    <div className="space-y-8">
      <section aria-label="Last night" className="border-t border-border pt-4">
        <LastNight pick={pick} targets={targets} onLog={openNew} onEdit={openEdit} />
      </section>

      <section aria-label="Sleep trend" className="border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className={LABEL}>Duration</h2>
          <SegmentedControl
            label="Range"
            options={[...RANGE_OPTIONS]}
            value={String(range)}
            onValueChange={(v) => setRange(Number(v) as RangeDays)}
            size="md"
          />
        </div>
        <p className="mt-3 text-[14px] tabular-nums">{averageLine(avg.avgMin, avg.count)}</p>
        {band && <p className="text-[12.5px] text-muted-foreground">Shaded band is your target, {band}. Gaps are nights you didn&apos;t log.</p>}
        <div className="mt-3">
          <SleepChart points={points} range={range} targetMinMin={targets.targetMinMin} targetMaxMin={targets.targetMaxMin} />
        </div>
      </section>

      <section aria-label="Consistency" className="border-t border-border pt-4">
        <h2 className={LABEL}>Consistency · last {range} days</h2>
        {lines ? (
          <ul className="mt-2 space-y-1 text-[14px]">
            <li>{lines.bed}</li>
            <li>{lines.wake}</li>
          </ul>
        ) : (
          <p className="mt-2 text-[14px] text-muted-foreground">
            Not enough nights yet. Log at least 3 nights in this range ({consistency.n} so far).
          </p>
        )}
      </section>

      <Link
        href="/me/recovery"
        className="flex min-h-14 items-center justify-between gap-3 border-y border-border py-3 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <span className="flex items-center gap-3">
          <Moon aria-hidden className="size-4 text-muted-foreground" />
          <span>
            <span className="block text-[15px]">Recovery check-ins and pain log</span>
            <span className="block text-[12.5px] text-muted-foreground">Energy, mood, stress and soreness</span>
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
      </Link>

      {pick?.isToday && (
        <div className="flex">
          <Button variant="secondary" className={BTN} icon={<Plus aria-hidden className="size-4" />} onClick={openNew}>
            Log a night
          </Button>
        </div>
      )}

      <SleepSheet
        open={sheet.open}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        initial={sheet.night}
        wakeDate={sheet.wakeDate}
        today={today}
        defaults={{ bedMinute: targets.bedMinute, wakeMinute: targets.wakeMinute }}
        knownNights={knownNights}
      />
    </div>
  );
}
