"use client";

import { weeklyPreview } from "./training-preview";

export function TrainingStep() {
  const week = weeklyPreview();
  return (
    <div className="space-y-5">
      <ul className="divide-y divide-border overflow-hidden rounded-[14px] border border-border">
        {week.map((d) => (
          <li key={d.weekday} className="flex min-h-11 items-center gap-3 px-4 py-2.5">
            <span className="w-10 text-[13px] font-medium text-muted-foreground">{d.dayLabel}</span>
            <span className="flex-1 text-[14px] text-foreground">{d.title}</span>
            {d.detail && <span className="text-[12.5px] tabular-nums text-muted-foreground">{d.detail}</span>}
          </li>
        ))}
      </ul>
      <p className="px-3 text-[13px] leading-relaxed text-muted-foreground">You can edit routines any time in Plan.</p>
      <p className="px-3 text-[13px] leading-relaxed text-muted-foreground">Running progresses gradually; start with easy run-walk.</p>
    </div>
  );
}
