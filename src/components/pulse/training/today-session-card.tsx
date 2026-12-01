"use client";

import { Check, Play, RotateCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { startSessionAction } from "@/app/(app)/train/actions";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { toast } from "@/components/toast-stack";
import type { StartSessionInput } from "@/modules/training";
import { formatDuration } from "./format";
import { KIND_LABEL, sessionHref } from "./routes";

export type TodayCardData = {
  localDate: string;
  scheduled: {
    templateId: string;
    name: string;
    kind: string;
    targetDurationMin: number | null;
    exerciseCount: number;
    weekNumber: number;
    weeks: number;
    isDeload: boolean;
    summary: string | null;
    session: { id: string; status: string } | null;
  } | null;
  /** Any other session still open (so it can be resumed). */
  openSession: { id: string; kind: string } | null;
  hasPlan: boolean;
};

const CARD = "rounded-[10px] border border-border bg-card p-5";
const LINK_BTN =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export function TodaySessionCard({ data }: { data: TodayCardData }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const { scheduled, openSession } = data;

  const begin = async (kind: string, templateId: string | null) => {
    setBusy(kind);
    try {
      const id = uuidv7();
      const res = await startSessionAction({ id, localDate: data.localDate, kind: kind as StartSessionInput["kind"], sessionTemplateId: templateId });
      if (res.ok) router.push(sessionHref(res.data.kind, res.data.id));
      else toast(res.error, { type: "error" });
    } catch {
      toast("Couldn't reach the server. Try again.", { type: "error" });
    } finally {
      setBusy(null);
    }
  };

  const open = scheduled?.session?.status === "in_progress" ? scheduled.session : null;
  const resume = open ?? openSession;
  const resumeKind = open ? scheduled!.kind : openSession?.kind;

  return (
    <section aria-label="Today's session" className={CARD}>
      <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">Today</p>

      {!scheduled ? (
        <>
          <h2 className="mt-2 font-display text-[28px] leading-tight">{data.hasPlan ? "Nothing scheduled today" : "No programme yet"}</h2>
          <p className="mt-1 text-[14px] text-muted-foreground">
            {data.hasPlan ? "You can still log an unplanned workout." : "Create a training week with Tempo or start a workout of your own."}
          </p>
        </>
      ) : (
        <>
          <div className="mt-2 flex items-start justify-between gap-3">
            <h2 className="font-display text-[28px] leading-tight">{scheduled.name}</h2>
            {scheduled.isDeload && <Badge tone="warning" size="sm">Lighter week</Badge>}
          </div>
          <p className="mt-1 text-[14px] text-muted-foreground tabular-nums">
            {KIND_LABEL[scheduled.kind] ?? scheduled.kind} · week {scheduled.weekNumber} of {scheduled.weeks}
            {scheduled.targetDurationMin ? ` · about ${formatDuration(scheduled.targetDurationMin * 60)}` : ""}
            {scheduled.exerciseCount ? ` · ${scheduled.exerciseCount} exercises` : ""}
          </p>
          {scheduled.summary && <p className="mt-1 text-[14px] text-muted-foreground">{scheduled.summary}</p>}
          {scheduled.kind === "rest" && <p className="mt-1 text-[14px] text-muted-foreground">Rest day. An easy walk is optional.</p>}
        </>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {resume && resumeKind ? (
          <Link href={sessionHref(resumeKind, resume.id)} className={`${LINK_BTN} bg-primary text-primary-foreground hover:bg-primary/90`}>
            <RotateCw aria-hidden className="size-4" /> Resume session
          </Link>
        ) : scheduled?.session?.status === "completed" ? (
          <>
            <Badge tone="success" icon={<Check aria-hidden className="size-3" />}>Done today</Badge>
            <Link href={`/train/history/${scheduled.session.id}`} className={`${LINK_BTN} border border-border hover:bg-accent`}>View summary</Link>
          </>
        ) : scheduled && scheduled.kind !== "rest" ? (
          <Button className="min-h-11" loading={busy === scheduled.kind} icon={<Play aria-hidden className="size-4" />} onClick={() => void begin(scheduled.kind, scheduled.templateId)}>
            Start
          </Button>
        ) : null}
        {!resume && (!scheduled || scheduled.kind === "rest" || scheduled.session?.status === "completed") && (
          <Button variant="secondary" className="min-h-11" loading={busy === "gym"} onClick={() => void begin("gym", null)}>
            Start an unplanned workout
          </Button>
        )}
      </div>
    </section>
  );
}
