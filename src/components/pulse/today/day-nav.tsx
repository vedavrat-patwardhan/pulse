import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { addDays } from "@/lib/local-date";

const BTN =
  "inline-flex size-11 items-center justify-center rounded-full text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

const href = (date: string, today: string) => (date === today ? "/today" : `/today?date=${date}`);

/** Previous / next day links; a way back to today when viewing another day. */
export function DayNav({ date, today }: { date: string; today: string }) {
  return (
    <nav aria-label="Change day" className="-ml-2 flex items-center gap-1">
      <Link href={href(addDays(date, -1), today)} aria-label="Previous day" className={BTN}>
        <ChevronLeft aria-hidden className="size-5" />
      </Link>
      <Link href={href(addDays(date, 1), today)} aria-label="Next day" className={BTN}>
        <ChevronRight aria-hidden className="size-5" />
      </Link>
      {date !== today && (
        <Link
          href="/today"
          className="ml-1 inline-flex min-h-11 items-center rounded-full px-3 text-[13.5px] font-medium text-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          Back to today
        </Link>
      )}
    </nav>
  );
}
