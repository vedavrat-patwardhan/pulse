"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { deletePainAction, resolvePainAction } from "@/app/(app)/me/recovery/actions";
import { Alert } from "@/components/alert";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Sparkline } from "@/components/sparkline";
import { toast } from "@/components/toast-stack";
import type { ActionResult } from "@/lib/action-result";
import type { CheckIn, PainRecord } from "@/modules/recovery";
import { CHECKIN_SCALES } from "@/modules/recovery/domain/checkin";
import { painAreaLabel, type PainWarning } from "@/modules/recovery/domain/pain";
import { CheckInSheet, CHECKIN_ROWS } from "./check-in-sheet";
import { DISCLAIMER, SIDE_LABEL, triggerLabel, typeLabel } from "./pain-labels";
import { PainLogSheet } from "./pain-log-sheet";

export type TrendView =
  | { status: "not_enough_data"; points: number }
  | { status: "ok"; average: number; points: Array<{ value: number; date: string }> };

const dateFmt = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const dayLabel = (localDate: string) => dateFmt.format(new Date(`${localDate}T00:00:00Z`));

const SECTION_TITLE = "text-[12px] font-medium tracking-wide text-muted-foreground uppercase";

export function RecoveryView({
  today,
  checkIn,
  trend,
  warnings,
  pain,
}: {
  today: string;
  checkIn: CheckIn | null;
  trend: TrendView;
  warnings: PainWarning[];
  pain: PainRecord[];
}) {
  const [checkInOpen, setCheckInOpen] = React.useState(false);
  const [painOpen, setPainOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PainRecord | undefined>();

  const logPain = () => {
    setEditing(undefined);
    setPainOpen(true);
  };

  return (
    <div className="motion-fade py-4 md:py-6">
      <PageHeader
        title="Recovery"
        description="Daily check-ins, your recovery trend and any pain you have logged."
        actions={[{ id: "log-pain", label: "Log pain", icon: <Plus aria-hidden className="size-4" />, primary: true, onAction: logPain }]}
      />
      <p className="mt-2 text-[13px] text-muted-foreground">{DISCLAIMER}</p>

      <div className="mt-8 space-y-10">
        <CheckInCard checkIn={checkIn} onOpen={() => setCheckInOpen(true)} />
        <TrendSection trend={trend} />
        <PainSection
          warnings={warnings}
          pain={pain}
          onLog={logPain}
          onEdit={(record) => {
            setEditing(record);
            setPainOpen(true);
          }}
        />
      </div>

      <CheckInSheet open={checkInOpen} onOpenChange={setCheckInOpen} localDate={today} initial={checkIn} />
      <PainLogSheet open={painOpen} onOpenChange={setPainOpen} initial={editing} />
    </div>
  );
}

function CheckInCard({ checkIn, onOpen }: { checkIn: CheckIn | null; onOpen: () => void }) {
  return (
    <section aria-labelledby="checkin-title" className="rounded-[10px] border border-border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="checkin-title" className={SECTION_TITLE}>
            Today&rsquo;s check-in
          </h2>
          <p className="mt-2 text-[15px] font-medium text-foreground">
            {checkIn ? "Checked in" : "How are you feeling today?"}
          </p>
          {!checkIn && <p className="mt-1 text-[13px] text-muted-foreground">Seven quick questions, under a minute. Skip any you like.</p>}
        </div>
        {checkIn && (
          <Button variant="secondary" size="sm" className="min-h-11" onClick={onOpen}>
            Edit
          </Button>
        )}
      </div>
      {checkIn ? (
        <>
          <dl className="mt-4 divide-y divide-border border-t border-border">
            {CHECKIN_SCALES.map((scale) => (
              <div key={scale} className="flex items-center justify-between py-2">
                <dt className="text-[13.5px] text-muted-foreground">{CHECKIN_ROWS[scale].label}</dt>
                <dd className="font-display text-[14px] text-foreground tabular-nums">
                  {checkIn[scale] === null ? <span className="text-muted-foreground">—</span> : `${checkIn[scale]}/5`}
                </dd>
              </div>
            ))}
          </dl>
          {checkIn.notes && <p className="mt-3 text-[13.5px] whitespace-pre-wrap text-foreground">{checkIn.notes}</p>}
        </>
      ) : (
        <Button className="mt-4 min-h-11" onClick={onOpen}>
          Check in
        </Button>
      )}
    </section>
  );
}

function TrendSection({ trend }: { trend: TrendView }) {
  return (
    <section aria-labelledby="trend-title">
      <h2 id="trend-title" className={SECTION_TITLE}>
        7-day recovery trend
      </h2>
      {trend.status === "ok" ? (
        <div className="mt-3">
          <p className="font-display text-[24px] leading-none text-foreground tabular-nums">
            {trend.average.toFixed(1)}
            <span className="text-[14px] text-muted-foreground"> / 5 average</span>
          </p>
          <Sparkline
            className="mt-3"
            data={trend.points}
            height={56}
            variant="area"
            showScrubber
            showLastPoint
            label="Recovery score over the last 7 days"
            format={{ maximumFractionDigits: 1 }}
          />
        </div>
      ) : (
        <p className="mt-3 text-[14px] text-muted-foreground">
          Not enough check-ins yet (needs 4 in the last 7 days).
          {trend.points > 0 && <span className="tabular-nums"> You have {trend.points} so far.</span>}
        </p>
      )}
      <p className="mt-3 text-[12.5px] text-muted-foreground">
        Stress, soreness and fatigue are flipped in this score, so a higher number always means feeling better.
      </p>
    </section>
  );
}

function PainSection({
  warnings,
  pain,
  onLog,
  onEdit,
}: {
  warnings: PainWarning[];
  pain: PainRecord[];
  onLog: () => void;
  onEdit: (record: PainRecord) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [deleting, setDeleting] = React.useState<PainRecord | null>(null);
  const [lastDeleting, setLastDeleting] = React.useState<PainRecord | null>(null);
  if (deleting && deleting !== lastDeleting) setLastDeleting(deleting);
  const shown = deleting ?? lastDeleting;

  const run = (call: () => Promise<ActionResult<unknown>>, success: string, done?: () => void) =>
    startTransition(async () => {
      try {
        const res = await call();
        if (res.ok) {
          toast(success, { type: "success" });
          done?.();
        } else if (res.code === "conflict") {
          toast("Changed elsewhere — refreshed");
          router.refresh();
          done?.();
        } else toast(res.error, { type: "error" });
      } catch {
        toast("Couldn't reach the server. Try again.", { type: "error" });
      }
    });

  return (
    <section aria-labelledby="pain-title">
      <h2 id="pain-title" className={SECTION_TITLE}>
        Pain log
      </h2>

      {warnings.length > 0 && (
        <div className="mt-3 space-y-2">
          {warnings.map((w) => (
            <Alert
              key={`${w.area}-${w.reason}`}
              tone="warning"
              title={`${painAreaLabel(w.area)}${w.side === "na" ? "" : ` (${SIDE_LABEL[w.side].toLowerCase()})`}`}
            >
              {w.message}
            </Alert>
          ))}
        </div>
      )}

      {pain.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            scene="done"
            title="No pain logged"
            description="Nothing to report. If something starts to hurt, log it here so you can spot patterns."
            action={{ label: "Log pain", onAction: onLog }}
          />
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {pain.map((p) => {
            const resolved = p.resolvedAt !== null;
            const side = p.side === "na" ? "" : ` · ${SIDE_LABEL[p.side]}`;
            return (
              <li key={p.id} className={`py-4 ${resolved ? "opacity-60" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium text-foreground">
                      {painAreaLabel(p.bodyArea)}
                      {side}
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {typeLabel(p.type)}
                      {p.trigger ? ` · ${triggerLabel(p.trigger)}` : ""} · {dayLabel(p.localDate)}
                    </p>
                  </div>
                  <span className="font-display shrink-0 text-[18px] leading-none text-foreground tabular-nums">{p.intensity}/10</span>
                </div>
                {(p.affectsMovement || resolved) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {p.affectsMovement && <Badge tone="warning">Affects movement</Badge>}
                    {resolved && <Badge tone="neutral">Resolved</Badge>}
                  </div>
                )}
                {p.trainingSession && (
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    During{" "}
                    <Link href="/train" className="text-foreground underline underline-offset-2">
                      {p.trainingSession.kind.replace(/_/g, " ")} session
                    </Link>{" "}
                    · {dayLabel(p.trainingSession.localDate)}
                  </p>
                )}
                {p.notes && <p className="mt-2 text-[13.5px] whitespace-pre-wrap text-foreground">{p.notes}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {!resolved && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-11"
                      disabled={pending}
                      onClick={() => run(() => resolvePainAction({ id: p.id, baseVersion: p.version }), "Marked as resolved")}
                    >
                      Resolve
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className="min-h-11" disabled={pending} onClick={() => onEdit(p)}>
                    Edit
                  </Button>
                  <Button variant="ghost" size="sm" className="min-h-11" disabled={pending} onClick={() => setDeleting(p)}>
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        size="sm"
        title="Delete this entry?"
        description={
          shown
            ? `${painAreaLabel(shown.bodyArea)}, ${shown.intensity}/10 on ${dayLabel(shown.localDate)}. This removes it from your log and from pain warnings.`
            : undefined
        }
        footer={({ close }) => (
          <div className="flex w-full justify-end gap-2">
            <Button variant="ghost" onClick={close} disabled={pending}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                shown && run(() => deletePainAction({ id: shown.id, baseVersion: shown.version }), "Entry deleted", close)
              }
            >
              Delete
            </Button>
          </div>
        )}
      />
    </section>
  );
}
