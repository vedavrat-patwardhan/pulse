"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteAssessmentAction } from "@/app/(app)/insights/assessments/actions";
import { Alert } from "@/components/alert";
import { Badge, type BadgeTone } from "@/components/badge";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/skeleton";
import { toast } from "@/components/toast-stack";
import type { AssessmentComparison, AssessmentSchedule, AssessmentView } from "@/modules/assessments";
import { checkpointLabel, type CheckpointStatus } from "@/modules/assessments/domain/schedule";
import { ASSESSMENT_SAFETY_NOTE, TEST_DEFINITIONS, isAssessmentTest } from "@/modules/assessments/domain/tests";
import { dayMonth, shortDate } from "../me/date-label";
import { RecordSheet } from "./record-sheet";

const Multiples = dynamic(() => import("./small-multiples").then((m) => m.SmallMultiples), {
  ssr: false,
  loading: () => <Skeleton shape="block" height={160} />,
});

const BTN = "min-h-11";
const H2 = "font-display text-[20px] leading-tight";
const STATUS: Record<CheckpointStatus, { label: string; tone: BadgeTone }> = {
  done: { label: "Done", tone: "success" },
  due: { label: "Due", tone: "primary" },
  overdue: { label: "Overdue", tone: "warning" },
  upcoming: { label: "Upcoming", tone: "neutral" },
};

const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0");

function Schedule({ schedule, onRecord }: { schedule: AssessmentSchedule; onRecord: (scheduleId: string) => void }) {
  return (
    <section aria-labelledby="schedule-h" className="space-y-2">
      <h2 id="schedule-h" className={H2}>Schedule</h2>
      <p className="text-[13.5px] text-muted-foreground">
        {schedule.planName ? `Checkpoints for ${schedule.planName}: the baseline at the start, then every 4 weeks.` : "No active training plan yet, so there is just a standalone baseline."}
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card">
        {schedule.items.map((s) => {
          const st = STATUS[s.status];
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[15px] font-medium">{checkpointLabel(s.weekNumber)}</p>
                <p className="text-[13px] text-muted-foreground tabular-nums">
                  {s.performedOn ? `Done ${shortDate(s.performedOn)}` : `Due ${shortDate(s.dueDate)}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={st.tone}>{st.label}</Badge>
                {s.status !== "done" && (s.status === "due" || s.status === "overdue") && (
                  <Button variant="secondary" className={BTN} onClick={() => onRecord(s.id)}>
                    Record
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Comparison({ comparison, schedule }: { comparison: AssessmentComparison; schedule: AssessmentSchedule }) {
  if (comparison.tests.length === 0) return null;
  const checkpoints = schedule.items.map((s) => ({ weekNumber: s.weekNumber, label: checkpointLabel(s.weekNumber) }));
  const multiples = comparison.tests.map((t) => {
    const byWeek = new Map(t.series.filter((p) => p.weekNumber !== null).map((p) => [p.weekNumber as number, p.value]));
    const loose = t.series.filter((p) => p.weekNumber === null);
    return {
      test: t.test,
      label: TEST_DEFINITIONS[t.test].label,
      unit: t.unit,
      points: [
        ...checkpoints.map((c) => ({ label: c.label, value: byWeek.get(c.weekNumber) ?? null })),
        ...loose.map((p) => ({ label: dayMonth(p.date), value: p.value })),
      ],
    };
  });
  return (
    <section aria-labelledby="compare-h" className="space-y-3">
      <h2 id="compare-h" className={H2}>Progress</h2>
      <div className="overflow-x-auto rounded-[12px] border border-border">
        <table className="w-full min-w-[460px] border-collapse text-left text-[14px]">
          <caption className="sr-only">Baseline, latest and change per test</caption>
          <thead className="bg-muted/40 text-[12px] tracking-wide text-muted-foreground uppercase">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Test</th>
              <th scope="col" className="px-3 py-2 font-medium">Baseline</th>
              <th scope="col" className="px-3 py-2 font-medium">Latest</th>
              <th scope="col" className="px-3 py-2 font-medium">Change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-card tabular-nums">
            {comparison.tests.map((t) => (
              <tr key={t.test}>
                <th scope="row" className="px-3 py-2 font-medium">{TEST_DEFINITIONS[t.test].label}</th>
                <td className="px-3 py-2">{t.baseline ? `${t.baseline.value} ${t.unit}` : "–"}</td>
                <td className="px-3 py-2">{t.latest ? `${t.latest.value} ${t.unit}` : "–"}</td>
                <td className="px-3 py-2">
                  {t.change === null ? <span className="text-muted-foreground">Only one result so far</span> : `${sign(t.change)} ${t.unit}${t.changePct === null ? "" : ` (${sign(t.changePct)}%)`}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Multiples items={multiples} />
    </section>
  );
}

function History({ assessments }: { assessments: AssessmentView[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState<string | null>(null);
  const remove = (a: AssessmentView) =>
    startTransition(async () => {
      try {
        const res = await deleteAssessmentAction({ id: a.id, baseVersion: a.version });
        if (!res.ok) {
          toast(res.error);
          return;
        }
        toast("Assessment deleted");
        setConfirming(null);
        router.refresh();
      } catch {
        toast("Couldn't reach the server. Try again.");
      }
    });

  if (assessments.length === 0) return null;
  return (
    <section aria-labelledby="history-h" className="space-y-2">
      <h2 id="history-h" className={H2}>Recorded assessments</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-[12px] border border-border bg-card">
        {assessments.map((a) => (
          <li key={a.id} className="space-y-1 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[15px] font-medium">
                {a.weekNumber === null ? "Standalone" : checkpointLabel(a.weekNumber)} · {shortDate(a.localDate)}
              </p>
              {confirming === a.id ? (
                <div className="flex items-center gap-2">
                  <Button variant="destructive" className={BTN} loading={pending} onClick={() => remove(a)}>
                    Delete
                  </Button>
                  <Button variant="ghost" className={BTN} onClick={() => setConfirming(null)}>
                    Keep
                  </Button>
                </div>
              ) : (
                <Button variant="ghost" className={BTN} onClick={() => setConfirming(a.id)}>
                  Delete…
                </Button>
              )}
            </div>
            <ul className="text-[13.5px] tabular-nums">
              {a.results.map((r) => (
                <li key={r.test}>
                  {isAssessmentTest(r.test) ? TEST_DEFINITIONS[r.test].label : r.test}: {r.value} {r.unit}
                  {r.notes ? <span className="text-muted-foreground"> ({r.notes})</span> : null}
                </li>
              ))}
            </ul>
            <p className="text-[12.5px] text-muted-foreground">
              {a.conditions.timeOfDay}
              {a.conditions.fasted ? " · fasted" : ""}
              {a.conditions.surface ? ` · ${a.conditions.surface}` : ""}
              {a.conditions.footwear ? ` · ${a.conditions.footwear}` : ""}
              {a.linked.length > 0 ? ` · ${a.linked.length} body ${a.linked.length === 1 ? "reading" : "readings"} saved in Body` : ""}
            </p>
            {a.conditions.notes && <p className="text-[13px] text-muted-foreground">{a.conditions.notes}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AssessmentsView({
  schedule,
  assessments,
  comparison,
  tz,
  today,
}: {
  schedule: AssessmentSchedule;
  assessments: AssessmentView[];
  comparison: AssessmentComparison;
  tz: string;
  today: string;
}) {
  const [sheet, setSheet] = useState<{ open: boolean; scheduleId: string | null }>({ open: false, scheduleId: null });
  const nextOpen = schedule.items.find((s) => s.status === "due" || s.status === "overdue") ?? null;

  return (
    <div className="space-y-8">
      <Alert tone="info" title="Self-paced checks, not tests of your limits">
        {ASSESSMENT_SAFETY_NOTE}
      </Alert>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" className={BTN} onClick={() => setSheet({ open: true, scheduleId: nextOpen?.id ?? null })}>
          Record assessment
        </Button>
        {nextOpen && <p className="text-[13.5px] text-muted-foreground">{checkpointLabel(nextOpen.weekNumber)} is {nextOpen.status === "overdue" ? "overdue" : "due"}.</p>}
      </div>

      <Schedule schedule={schedule} onRecord={(id) => setSheet({ open: true, scheduleId: id })} />

      {assessments.length === 0 ? (
        <EmptyState
          scene="chart"
          title="No assessments yet"
          description="Record a baseline to compare later checkpoints against. It takes about 15 minutes."
        />
      ) : (
        <>
          <Comparison comparison={comparison} schedule={schedule} />
          <History assessments={assessments} />
        </>
      )}

      <RecordSheet
        open={sheet.open}
        onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
        tz={tz}
        today={today}
        schedule={schedule.items}
        preselectedId={sheet.scheduleId}
      />
    </div>
  );
}
