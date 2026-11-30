import Link from "next/link";
import type { Report } from "@/modules/reports";
import type { Statement } from "@/modules/reports";
import { dayMonth } from "../me/date-label";
import { PrintButton } from "./print-button";
import { reportStats } from "./report-model";

const H2 = "font-display text-[20px] leading-tight";

function StatementList({ id, title, items, empty }: { id: string; title: string; items: Statement[]; empty?: string }) {
  if (items.length === 0 && !empty) return null;
  return (
    <section aria-labelledby={id} className="break-inside-avoid">
      <h2 id={id} className={H2}>{title}</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-[14px] text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border rounded-[12px] border border-border bg-card">
          {items.map((s) => (
            <li key={s.id} className="px-4 py-3 text-[14.5px]">{s.text}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A printable weekly or monthly report. Rule-based sentences only; nothing here diagnoses or explains causes. */
export function ReportView({ report, nav }: { report: Report; nav: { prev: string; next: string | null; kindLabel: string } }) {
  const st = report.statements;
  const stats = reportStats(report);
  return (
    <article className="report space-y-8">
      <header className="report-header space-y-1">
        <p className="text-[13px] text-muted-foreground">
          {dayMonth(report.from)} – {dayMonth(report.to)}
          {report.inProgress ? ` · still in progress, counted through ${dayMonth(report.through)}` : ""}
        </p>
        {report.previous && (
          <p className="text-[13px] text-muted-foreground">
            Compared with {dayMonth(report.previous.from)} – {dayMonth(report.previous.to)}
          </p>
        )}
        <div className="print:hidden flex flex-wrap items-center gap-2 pt-2 text-[14px] font-medium text-primary">
          <Link href={nav.prev} className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">← Previous {nav.kindLabel}</Link>
          {nav.next && <Link href={nav.next} className="inline-flex min-h-11 items-center rounded-full px-3 hover:bg-accent">Next {nav.kindLabel} →</Link>}
          <PrintButton />
        </div>
      </header>

      <section aria-labelledby="numbers-h" className="break-inside-avoid">
        <h2 id="numbers-h" className={H2}>The numbers</h2>
        <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-[12px] border border-border bg-border md:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="bg-card px-4 py-3">
              <dt className="text-[12px] text-muted-foreground">{s.label}</dt>
              <dd className="font-display text-[22px] leading-tight tabular-nums">{s.value}</dd>
              <dd className="text-[12px] text-muted-foreground">{s.detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <StatementList id="improving-h" title="Improving" items={st.improving} empty="Nothing improved on the previous period by enough to report." />
      <StatementList id="attention-h" title="Needs attention" items={st.needsAttention} empty="Nothing flagged by the rules this period." />
      <StatementList id="overview-h" title="Overview" items={st.overview} />
      <StatementList id="nodata-h" title="Not enough data" items={st.notEnoughData} />

      <p className="text-[12.5px] text-muted-foreground">
        These sentences come from fixed rules applied to what you logged. They describe your numbers and do not explain causes or give medical advice.
      </p>
    </article>
  );
}
