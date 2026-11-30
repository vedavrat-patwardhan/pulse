"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { endVacationAction } from "@/app/(app)/me/vacation/actions";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import { formatVacationDate } from "../vacation/vacation-logic";

export type TodayVacation = { id: string; version: number; startDate: string; endDate: string; note: string | null };

/** Calm replacement for the Now card while the viewed day is inside a vacation. */
export function VacationCard({ vacation, today }: { vacation: TodayVacation; today: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const year = today.slice(0, 4);
  const activeNow = vacation.startDate <= today && today <= vacation.endDate;

  const endNow = async () => {
    setPending(true);
    const res = await endVacationAction({ id: vacation.id });
    setPending(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success("Vacation ended");
    router.refresh();
  };

  return (
    <section aria-label="Vacation" className="rounded-[18px] border border-border bg-card p-5">
      <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Vacation</p>
      <h2 className="mt-1 text-[20px] font-medium">On vacation until {formatVacationDate(vacation.endDate, year)}</h2>
      <p className="mt-1 text-[13.5px] text-muted-foreground">
        {vacation.note ? `${vacation.note}. ` : ""}No reminders, and these days aren&apos;t counted as missed. You can still log anything you like.
      </p>
      {activeNow && (
        <div className="mt-4">
          <Button variant="secondary" className="min-h-11" loading={pending} statusLabels={{ pending: "Ending" }} onClick={endNow}>
            End vacation now
          </Button>
        </div>
      )}
    </section>
  );
}
