"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { pauseAction } from "@/app/(app)/me/notifications/actions";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";

function untilLabel(iso: string, tz: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat("en", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(d);
}

export function PauseControls({ pausedUntil, tz }: { pausedUntil: string | null; tz: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (mode: "hour" | "tomorrow" | "resume") =>
    startTransition(async () => {
      const res = await pauseAction(mode);
      if (res.ok) {
        toast(mode === "resume" ? "Reminders resumed" : "Reminders paused");
        router.refresh();
      } else toast.error(res.error);
    });

  return (
    <section aria-label="Pause reminders" className="border-t border-border pt-4">
      <h2 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Pause</h2>
      {pausedUntil ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px]">All reminders paused until {untilLabel(pausedUntil, tz)}</p>
          <Button variant="outline" onClick={() => run("resume")} disabled={pending}>
            Resume now
          </Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => run("hour")} disabled={pending}>
            Pause all for 1 hour
          </Button>
          <Button variant="outline" onClick={() => run("tomorrow")} disabled={pending}>
            Pause all until tomorrow
          </Button>
        </div>
      )}
    </section>
  );
}
