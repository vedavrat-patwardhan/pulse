import { ChevronRight } from "lucide-react";
import Link from "next/link";

const ROW = "flex min-h-14 w-full items-center justify-between gap-3 border-b border-border py-3 text-left";
const INTERACTIVE = "outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/40";

/** Section title above a hairline list. */
export function MeSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-border">
      <h2 className="pt-4 text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{title}</h2>
      <div className="mt-1">{children}</div>
    </section>
  );
}

function Body({ title, detail }: { title: string; detail?: string }) {
  return (
    <span className="min-w-0">
      <span className="block text-[15px]">{title}</span>
      {detail && <span className="block text-[12.5px] text-muted-foreground tabular-nums">{detail}</span>}
    </span>
  );
}

/** A row that goes to another screen. */
export function LinkRow({ href, title, detail }: { href: string; title: string; detail?: string }) {
  return (
    <Link href={href} className={`${ROW} ${INTERACTIVE}`}>
      <Body title={title} detail={detail} />
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** A row that opens a sheet. */
export function ButtonRow({ title, detail, onClick }: { title: string; detail?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${ROW} ${INTERACTIVE}`}>
      <Body title={title} detail={detail} />
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** A row that only informs: not interactive, no chevron. */
export function InfoRow({ title, detail }: { title: string; detail: string }) {
  return (
    <div className={`${ROW} text-muted-foreground`}>
      <Body title={title} detail={detail} />
    </div>
  );
}
