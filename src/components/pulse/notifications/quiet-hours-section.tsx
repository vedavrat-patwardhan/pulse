"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setQuietHoursAction } from "@/app/(app)/me/notifications/actions";
import { Switch } from "@/components/switch";
import { TimePicker } from "@/components/time-picker";
import { toast } from "@/components/toast-stack";
import type { QuietHours } from "@/modules/notifications/domain/types";
import { hhmmToMinute, minuteToHHMM } from "./rule-meta";

const DEFAULT: QuietHours = { enabled: false, startMinute: 22 * 60, endMinute: 6 * 60 + 30 };

export function QuietHoursSection({ quietHours }: { quietHours: QuietHours | null }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [value, setValue] = useState<QuietHours>(quietHours ?? DEFAULT);

  const save = (next: QuietHours) => {
    const previous = value;
    setValue(next);
    startTransition(async () => {
      const res = await setQuietHoursAction(next);
      if (res.ok) router.refresh();
      else {
        setValue(previous);
        toast.error(res.error);
      }
    });
  };

  return (
    <section aria-label="Quiet hours" className="border-t border-border pt-4">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Quiet hours</h2>
      <div className="mt-2">
        <Switch
          label="Hold reminders overnight"
          description="Reminders that respect quiet hours stay silent in this window."
          checked={value.enabled}
          onCheckedChange={(enabled) => save({ ...value, enabled })}
        />
      </div>
      {value.enabled && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <TimePicker
            label="From"
            value={minuteToHHMM(value.startMinute)}
            onValueChange={(v) => {
              const m = hhmmToMinute(v);
              if (m !== null && m !== value.endMinute) save({ ...value, startMinute: m });
            }}
          />
          <TimePicker
            label="Until"
            value={minuteToHHMM(value.endMinute)}
            onValueChange={(v) => {
              const m = hhmmToMinute(v);
              if (m !== null && m !== value.startMinute) save({ ...value, endMinute: m });
            }}
          />
        </div>
      )}
    </section>
  );
}
