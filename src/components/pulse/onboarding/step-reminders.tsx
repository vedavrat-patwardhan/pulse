"use client";

import { useFormContext } from "react-hook-form";
import { Switch } from "@/components/switch";
import { TimePicker } from "@/components/time-picker";
import { useFieldError, useSetValue } from "./fields";
import { REMINDER_SWITCHES, type FormValues } from "./form-model";

export function RemindersStep() {
  const { watch, getValues } = useFormContext<FormValues>();
  const set = useSetValue();
  const r = watch("reminders");
  const startError = useFieldError("reminders.quietStart");
  const endError = useFieldError("reminders.quietEnd");

  const toggleQuiet = (on: boolean) => {
    set("reminders.quietEnabled", on);
    // Start from the sleep window chosen earlier, when there is one.
    if (on && !getValues("reminders.quietStart") && !getValues("reminders.quietEnd")) {
      set("reminders.quietStart", getValues("bed"));
      set("reminders.quietEnd", getValues("wake"));
    }
  };

  return (
    <div className="space-y-6">
      <ul className="divide-y divide-border">
        {REMINDER_SWITCHES.map(({ key, label, description }) => (
          <li key={key} className="flex min-h-11 items-center py-2.5">
            <Switch className="w-full" label={label} description={description} checked={r[key]} onCheckedChange={(on) => set(`reminders.${key}`, on)} labelPosition="start" />
          </li>
        ))}
        <li className="flex min-h-11 items-center py-2.5">
          <Switch className="w-full" label="Quiet hours" description="No reminders in this window." checked={r.quietEnabled} onCheckedChange={toggleQuiet} labelPosition="start" />
        </li>
      </ul>
      {r.quietEnabled && (
        <div className="grid grid-cols-2 gap-3">
          <TimePicker label="Quiet from" value={r.quietStart || null} onValueChange={(t) => set("reminders.quietStart", t ?? "")} error={startError} />
          <TimePicker label="Quiet until" value={r.quietEnd || null} onValueChange={(t) => set("reminders.quietEnd", t ?? "")} error={endError} />
        </div>
      )}
      <p className="px-3 text-[12.5px] leading-relaxed text-muted-foreground">
        Notifications arrive in a later update and depend on your browser; on iPhone they need the app added to your Home Screen.
      </p>
    </div>
  );
}
