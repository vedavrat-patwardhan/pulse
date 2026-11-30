"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updateSettingsAction } from "@/app/(app)/me/actions";
import { Button } from "@/components/button";
import { SegmentedControl } from "@/components/segmented-control";
import { Sheet } from "@/components/sheet";
import { toast } from "@/components/toast-stack";
import { TimezonePicker } from "@/components/timezone-picker";

const BTN = "min-h-11";

type Props = { timezone: string; lengthUnit: "cm" | "in"; version: number };

function UnitsForm({ timezone, lengthUnit, version, onClose }: Props & { onClose: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [tz, setTz] = useState(timezone);
  const [length, setLength] = useState(lengthUnit);
  const [error, setError] = useState<string | null>(null);
  const changed = tz !== timezone || length !== lengthUnit;

  const save = () => {
    setError(null);
    startTransition(async () => {
      try {
        const res = await updateSettingsAction({
          baseVersion: version,
          patch: {
            ...(tz !== timezone ? { timezone: tz } : {}),
            ...(length !== lengthUnit ? { unitPrefs: { length, weight: "kg" as const } } : {}),
          },
        });
        if (res.ok) {
          toast("Preferences updated", { type: "success" });
          onClose();
        } else if (res.code === "conflict") {
          toast("Changed elsewhere, refreshed");
          router.refresh();
          onClose();
        } else setError(res.error);
      } catch {
        setError("Couldn't reach the server. Try again.");
      }
    });
  };

  return (
    <div className="space-y-6 pb-2">
      <div className="space-y-2">
        <p className="px-1 text-[13px] font-medium">Length</p>
        <SegmentedControl
          label="Length unit"
          block
          options={[
            { value: "cm", label: "Centimetres" },
            { value: "in", label: "Inches" },
          ]}
          value={length}
          onValueChange={(v) => setLength(v as "cm" | "in")}
        />
        <p className="px-1 text-[12.5px] text-muted-foreground">Weight is in kilograms.</p>
      </div>
      <div className="space-y-2">
        <TimezonePicker label="Timezone" value={tz} onChange={(iana) => setTz(iana)} />
        <p className="px-1 text-[12.5px] text-muted-foreground">Changes which day is &ldquo;today&rdquo; and when your planned times fall.</p>
      </div>
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" className={BTN} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" className={BTN} loading={pending} disabled={!changed} onClick={save}>
          Save
        </Button>
      </div>
    </div>
  );
}

export function UnitsSheet({ open, onOpenChange, ...props }: Props & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((s) => s + 1);
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Units and timezone">
      <UnitsForm key={session} {...props} onClose={() => onOpenChange(false)} />
    </Sheet>
  );
}
