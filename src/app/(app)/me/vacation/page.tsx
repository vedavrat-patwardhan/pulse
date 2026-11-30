import type { Metadata } from "next";
import { Suspense } from "react";
import { MeHeader } from "@/components/pulse/me/me-header";
import { toVacationDto } from "@/components/pulse/vacation/vacation-logic";
import { VacationView } from "@/components/pulse/vacation/vacation-view";
import { getAppCtx } from "@/lib/get-ctx";
import { todayIn } from "@/lib/time";
import { listVacations } from "@/modules/vacation";

export const metadata: Metadata = { title: "Vacation", robots: { index: false, follow: false } };

async function VacationContent() {
  const ctx = await getAppCtx();
  const { current, upcoming, past } = await listVacations(ctx);
  return (
    <div className="motion-fade">
      <VacationView
        today={todayIn(ctx.tz)}
        current={current ? toVacationDto(current) : null}
        upcoming={upcoming.map(toVacationDto)}
        past={past.map(toVacationDto)}
      />
    </div>
  );
}

export default function VacationPage() {
  return (
    <div className="py-4 md:py-6">
      <MeHeader title="Vacation" description="Pause reminders and plans. Vacation days aren't counted as missed." />
      <div className="mt-6">
        <Suspense>
          <VacationContent />
        </Suspense>
      </div>
    </div>
  );
}
