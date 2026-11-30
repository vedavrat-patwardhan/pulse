import Link from "next/link";
import { monthTitle, weekTitle } from "@/modules/reports/domain/periods";

const ROW = "flex min-h-11 items-center justify-between gap-3 px-4 py-3 text-[14.5px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring";

/** Recent weeks and months, each linking to its report. The current period is marked as in progress. */
export function ReportsList({ weeks, months, currentWeek, currentMonth }: { weeks: string[]; months: string[]; currentWeek: string; currentMonth: string }) {
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <section aria-labelledby="weeks-h">
        <h2 id="weeks-h" className="font-display text-[20px]">Weeks</h2>
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card">
          {weeks.map((w) => (
            <li key={w}>
              <Link href={`/insights/reports/week/${w}`} className={ROW}>
                <span>{weekTitle(w)}</span>
                {w === currentWeek && <span className="text-[12px] text-muted-foreground">in progress</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="months-h">
        <h2 id="months-h" className="font-display text-[20px]">Months</h2>
        <ul className="mt-2 divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card">
          {months.map((m) => (
            <li key={m}>
              <Link href={`/insights/reports/month/${m}`} className={ROW}>
                <span>{monthTitle(m)}</span>
                {m === currentMonth && <span className="text-[12px] text-muted-foreground">in progress</span>}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
