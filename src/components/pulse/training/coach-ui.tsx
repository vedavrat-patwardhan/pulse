"use client";

import { useRef, type ReactNode } from "react";
import { uuidv7 } from "uuidv7";
import { startSessionAction } from "@/app/(app)/train/actions";
import { Button } from "@/components/button";
import { flowKind, type WorkoutFlow } from "@/modules/training/domain/flow";
import { KIND_LABEL, sessionHref } from "./routes";
import { useTrainAction } from "./use-train-action";

export const fieldClass = "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-primary";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1.5 text-sm font-medium"><span>{label}</span>{children}</label>;
}

export function KindSelect({ value, onChange }: { value: WorkoutFlow["kind"]; onChange: (kind: WorkoutFlow["kind"]) => void }) {
  return <select className={fieldClass} value={value} onChange={(event) => onChange(flowKind.parse(event.target.value))}>
    {flowKind.options.map((kind) => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}
  </select>;
}

function formatSeconds(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return [minutes ? `${minutes} min` : "", remainder ? `${remainder} s` : ""].filter(Boolean).join(" ");
}

export function FlowSteps({ flow }: { flow: WorkoutFlow }) {
  return (
    <ol className="divide-y divide-border border-y border-border">
      {flow.steps.map((step, index) => (
        <li key={index} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[1fr_auto]">
          <div>
            <p className="font-medium">{step.name}</p>
            {step.notes && <p className="text-muted-foreground">{step.notes}</p>}
          </div>
          <span className="tabular-nums text-muted-foreground">
            {step.sets > 1 && `${step.sets} × `}{step.durationSec != null ? formatSeconds(step.durationSec) : `${step.reps} reps`}
            {step.restSec > 0 && (step.sets > 1 || index < flow.steps.length - 1) ? ` · ${formatSeconds(step.restSec)} rest` : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function CoachPanel({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-5 md:p-6">
      <header>
        <h2 id={`${id}-heading`} className="font-display text-2xl leading-tight">{title}</h2>
        {description && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p>}
      </header>
      {children}
    </section>
  );
}

export function WorkoutStartButton({ id, kind, date, activityId }: { id: string; kind: WorkoutFlow["kind"]; date: string; activityId?: string }) {
  const requestId = useRef<string | null>(null);
  const { pending, run, router } = useTrainAction();
  async function start() {
    requestId.current ??= uuidv7();
    const result = await run(() => startSessionAction({ id: requestId.current!, localDate: date, kind, sessionTemplateId: id, plannedActivityId: activityId }));
    if (result) router.push(sessionHref(result.kind, result.id));
  }
  return <Button size="sm" className="min-h-10" loading={pending} onClick={() => void start()}>Start workout</Button>;
}
