"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, isLocalDate } from "@/lib/local-date";
import { longDateLabel, weekStartOf } from "./activity-model";

const BUTTON = "inline-flex min-h-11 min-w-0 cursor-pointer items-center justify-center rounded-lg text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export function DayNav({ date, today, onSelect }: { date: string; today: string; onSelect: (date: string) => void }) {
  const start = weekStartOf(date);
  return (
    <nav aria-label="Change day" className="space-y-1 border-b border-border bg-background pb-2 pt-1">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onSelect(addDays(date, -1))} aria-label="Previous day" className={`${BUTTON} w-11 shrink-0`}>
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <input
          type="date"
          aria-label="Choose date"
          value={date}
          onChange={(event) => { if (isLocalDate(event.target.value)) onSelect(event.target.value); }}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:flex-none"
        />
        <button type="button" onClick={() => onSelect(addDays(date, 1))} aria-label="Next day" className={`${BUTTON} w-11 shrink-0`}>
          <ChevronRight aria-hidden className="size-5" />
        </button>
        <button type="button" onClick={() => onSelect(today)} aria-current={date === today ? "date" : undefined} className={`${BUTTON} shrink-0 px-2 font-medium text-primary sm:px-3`}>
          Today
        </button>
      </div>
      <div className="grid max-w-xl grid-cols-7 gap-0.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, index) => {
          const day = addDays(start, index);
          return (
            <button key={label} type="button" aria-label={longDateLabel(day)} aria-pressed={day === date}
              onClick={() => onSelect(day)}
              className={`${BUTTON} flex-col gap-0.5 px-0.5 tabular-nums ${day === date ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground"}`}>
              <span className="text-xs">{label}</span>
              <span className={day === today ? "font-semibold text-primary" : "text-foreground"}>{Number(day.slice(-2))}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
