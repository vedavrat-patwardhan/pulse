"use client";

import * as React from "react";
import { DatePicker } from "@/components/date-picker";
import { SegmentedControl } from "@/components/segmented-control";
import type { Recurrence } from "@/modules/routine/domain/recurrence";
import { WEEKDAY_ORDER, formatShortDate, recurrenceSummary, weekdayShort, type WeekStart } from "./plan-logic";

/** A recurrence that may be mid-edit (a dates list can be empty until the first date is added). */
export type RecurrenceDraft = Recurrence;

export function isRecurrenceValid(rec: RecurrenceDraft): boolean {
  if (rec.type === "weekly") return rec.days.length >= 1;
  if (rec.type === "dates") return rec.dates.length >= 1;
  return true;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export function RecurrenceEditor({
  value,
  weekStartsOn,
  onChange,
}: {
  value: RecurrenceDraft;
  weekStartsOn: WeekStart;
  onChange: (next: RecurrenceDraft) => void;
}) {
  const [hint, setHint] = React.useState<string | null>(null);
  const order = weekStartsOn === 0 ? [0, 1, 2, 3, 4, 5, 6] : WEEKDAY_ORDER;

  const switchType = (type: string) => {
    setHint(null);
    if (type === value.type) return;
    if (type === "daily") onChange({ type: "daily" });
    else if (type === "weekly") onChange({ type: "weekly", days: [1, 2, 3, 4, 5] });
    else onChange({ type: "dates", dates: [] });
  };

  const toggleDay = (day: number) => {
    if (value.type !== "weekly") return;
    const on = value.days.includes(day);
    if (on && value.days.length === 1) {
      setHint("Pick at least one day, or switch to specific dates.");
      return;
    }
    setHint(null);
    onChange({ type: "weekly", days: on ? value.days.filter((d) => d !== day) : [...value.days, day] });
  };

  const addDate = (date: string | null) => {
    if (value.type !== "dates" || !date || value.dates.includes(date)) return;
    onChange({ type: "dates", dates: [...value.dates, date].sort() });
  };

  return (
    <div className="space-y-3">
      <SegmentedControl
        label="Repeats"
        size="sm"
        value={value.type}
        onValueChange={switchType}
        options={[
          { value: "daily", label: "Daily" },
          { value: "weekly", label: "Weekly" },
          { value: "dates", label: "Specific dates" },
        ]}
      />

      {value.type === "weekly" && (
        <div role="group" aria-label="Days of the week" className="flex flex-wrap gap-1.5">
          {order.map((day) => {
            const on = value.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(day)}
                className={`h-8 min-w-12 cursor-pointer rounded-full px-3 text-[13px] font-medium transition-colors ${FOCUS} ${
                  on ? "bg-primary text-primary-foreground" : "text-foreground shadow-[inset_0_0_0_1px_var(--border)] hover:bg-accent"
                }`}
              >
                {weekdayShort(day)}
              </button>
            );
          })}
        </div>
      )}

      {value.type === "dates" && (
        <div className="space-y-3">
          <div className="max-w-56">
            <DatePicker label="Add a date" value={null} weekStartsOn={weekStartsOn} onValueChange={addDate} placeholder="Choose a date" />
          </div>
          {value.dates.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5" aria-label="Dates this routine applies to">
              {value.dates.map((date) => (
                <li key={date} className="flex items-center rounded-full bg-muted pl-3 text-[13px] text-foreground">
                  <span className="tabular-nums">{formatShortDate(date)}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${formatShortDate(date)}`}
                    onClick={() => onChange({ type: "dates", dates: value.dates.filter((d) => d !== date) })}
                    className={`ml-1 flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground ${FOCUS}`}
                  >
                    <svg viewBox="0 0 16 16" className="size-3.5" fill="none" aria-hidden="true">
                      <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Add at least one date. Until you do, the routine keeps its previous schedule.</p>
          )}
        </div>
      )}

      {hint && (
        <p role="status" className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <p className="text-sm text-muted-foreground">Applies: {recurrenceSummary(isRecurrenceValid(value) ? value : null)}</p>
    </div>
  );
}
