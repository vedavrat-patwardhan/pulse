"use client";

import { Check, ClipboardCheck, Clock, Pause, Play, RotateCcw, SkipForward, Trash2, Utensils } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, type ButtonVariant } from "@/components/button";
import { Dialog } from "@/components/dialog";
import { InlineEdit } from "@/components/inline-edit";
import { Select } from "@/components/select";
import { Sheet } from "@/components/sheet";
import { StepperInput } from "@/components/stepper-input";
import { TimePicker } from "@/components/time-picker";
import { formatMinute, instantToLocalMinute, plannedToInstant } from "@/lib/time";
import { MEAL_LABEL } from "@/modules/nutrition/domain/nutrition";
import { allowedActions, plannedCompletionWindow, RESCHEDULABLE_FROM, type TransitionAction } from "@/modules/day/domain/status";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "../category-meta";
import { deltaLabel, deltaMinutes, durationLabel, formatClock, timeToMinute, type ActivityView } from "../today/activity-model";
import { mealLogHref, mealTypeForActivity, trainingActionLabel } from "../today/today-model";
import { useMediaQuery } from "../today/use-clock";
import { isTrainingCategory, StartSessionButton } from "../training/start-session-button";
import { StatusLabel } from "./status-label";
import type { ActivityOps } from "./use-activity-ops";

const BTN = "min-h-11";
const CATEGORY_OPTIONS = CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }));

const ACTION_META: Record<TransitionAction, { label: string; icon: React.ReactNode; variant: ButtonVariant }> = {
  start: { label: "Start", icon: <Play aria-hidden className="size-4" />, variant: "primary" },
  pause: { label: "Pause", icon: <Pause aria-hidden className="size-4" />, variant: "secondary" },
  resume: { label: "Resume", icon: <Play aria-hidden className="size-4" />, variant: "secondary" },
  complete: { label: "Complete", icon: <Check aria-hidden className="size-4" />, variant: "primary" },
  completeNow: { label: "Done now", icon: <Check aria-hidden className="size-4" />, variant: "secondary" },
  skip: { label: "Skip", icon: <SkipForward aria-hidden className="size-4" />, variant: "ghost" },
  reopen: { label: "Reopen", icon: <RotateCcw aria-hidden className="size-4" />, variant: "secondary" },
};

const range = (a: Pick<ActivityView, "plannedStartMinute" | "plannedEndMinute">) =>
  `${formatMinute(a.plannedStartMinute)} – ${formatMinute(a.plannedEndMinute)}`;

function Row({ label, children, action }: { label: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="border-b border-border py-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{label}</h3>
        {action}
      </div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

function PlannedRow({ a, ops }: { a: ActivityView; ops: ActivityOps }) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState<string | null>(formatMinute(a.plannedStartMinute));
  const [end, setEnd] = useState<string | null>(formatMinute(a.plannedEndMinute));
  const [error, setError] = useState<string | null>(null);
  const canReschedule = RESCHEDULABLE_FROM.includes(a.status);

  const open = () => {
    setStart(formatMinute(a.plannedStartMinute));
    setEnd(formatMinute(a.plannedEndMinute));
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    const s = timeToMinute(start);
    let e = timeToMinute(end);
    if (s === null || e === null) return setError("Choose a start and an end time.");
    if (e <= s) e += 1440; // an end earlier than the start means after midnight
    if (await ops.reschedule(a, s, e)) setEditing(false);
  };

  return (
    <Row
      label="Planned"
      action={
        canReschedule && !editing ? (
          <div className="-mr-2 flex items-center gap-1">
            <Button variant="ghost" size="sm" className={BTN} icon={<Clock aria-hidden className="size-4" />} onClick={() => void ops.reschedule(a, a.plannedStartMinute + 15, a.plannedEndMinute + 15)}>
              Move +15 min
            </Button>
            <Button variant="ghost" size="sm" className={BTN} onClick={open}>
              Edit
            </Button>
          </div>
        ) : undefined
      }
    >
      {editing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <TimePicker label="Start" value={start} onValueChange={setStart} minuteStep={5} />
            <TimePicker label="End" value={end} onValueChange={setEnd} minuteStep={5} />
          </div>
          {error && (
            <p role="alert" className="text-[13px] text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className={BTN} onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button variant="primary" className={BTN} onClick={() => void save()}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-[15px] tabular-nums">
          {range(a)} <span className="text-muted-foreground">({durationLabel(a.plannedEndMinute - a.plannedStartMinute)})</span>
          {a.rescheduledCount > 0 && <span className="ml-2 text-[12.5px] text-muted-foreground">Rescheduled {a.rescheduledCount}×</span>}
        </p>
      )}
    </Row>
  );
}

function ActualRow({ a, date, tz, ops }: { a: ActivityView; date: string; tz: string; ops: ActivityOps }) {
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [dur, setDur] = useState(0);
  const [durTouched, setDurTouched] = useState(false);
  const canCorrect = a.status === "in_progress" || a.status === "paused" || a.status === "completed";
  const completed = a.status === "completed";
  const delta = deltaMinutes(a, date, tz);

  const open = () => {
    setStart(a.actualStartAt ? formatClock(a.actualStartAt, tz) : null);
    setEnd(a.actualEndAt ? formatClock(a.actualEndAt, tz) : null);
    setDur(a.actualDurationMin ?? 0);
    setDurTouched(false);
    setEditing(true);
  };

  // Keep the day the recorded instant was on (matters only for activities that cross midnight).
  const toInstant = (time: string, ref: Date | null) => {
    const minute = timeToMinute(time);
    if (minute === null) return undefined;
    const dayBase = ref ? Math.floor(instantToLocalMinute(ref, date, tz) / 1440) * 1440 : 0;
    return plannedToInstant(date, dayBase + minute, tz);
  };

  const save = async () => {
    const times: Parameters<ActivityOps["correctTimes"]>[1] = {};
    if (start && start !== (a.actualStartAt ? formatClock(a.actualStartAt, tz) : null)) {
      times.actualStartAt = toInstant(start, a.actualStartAt);
    }
    if (completed && end && end !== (a.actualEndAt ? formatClock(a.actualEndAt, tz) : null)) {
      times.actualEndAt = toInstant(end, a.actualEndAt);
    }
    if (completed && durTouched) times.durationMin = dur;
    if (Object.keys(times).length === 0) return setEditing(false);
    if (await ops.correctTimes(a, times)) setEditing(false);
  };

  return (
    <Row
      label="Actual"
      action={
        canCorrect && !editing ? (
          <Button variant="ghost" size="sm" className={`${BTN} -mr-2`} onClick={open}>
            Correct
          </Button>
        ) : undefined
      }
    >
      {editing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <TimePicker label="Started" value={start} onValueChange={setStart} minuteStep={1} />
            {completed && <TimePicker label="Ended" value={end} onValueChange={setEnd} minuteStep={1} />}
          </div>
          {completed && (
            <StepperInput
              label="Duration (optional override)"
              value={dur}
              onValueChange={(v) => {
                setDur(v);
                setDurTouched(true);
              }}
              min={0}
              max={1440}
              step={1}
              largeStep={10}
              unit="min"
              variant="field"
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" className={BTN} onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button variant="primary" className={BTN} onClick={() => void save()}>
              Save
            </Button>
          </div>
        </div>
      ) : a.actualStartAt ? (
        <p className="text-[15px] tabular-nums">
          {formatClock(a.actualStartAt, tz)}
          {a.actualEndAt ? ` – ${formatClock(a.actualEndAt, tz)}` : completed ? "" : " – now"}
          {a.actualDurationMin !== null && <span className="text-muted-foreground"> ({durationLabel(a.actualDurationMin)})</span>}
          {delta !== null && <span className="ml-2 text-[12.5px] text-muted-foreground">{deltaLabel(delta)} vs plan</span>}
        </p>
      ) : (
        <p className="text-[15px] text-muted-foreground">Not started</p>
      )}
    </Row>
  );
}

function Detail({
  a,
  date,
  tz,
  now,
  ops,
  onDelete,
  onCheckIn,
}: {
  a: ActivityView;
  date: string;
  tz: string;
  now: Date;
  ops: ActivityOps;
  onDelete: () => void;
  onCheckIn?: (a: ActivityView) => void;
}) {
  const router = useRouter();
  const mealType = mealTypeForActivity(a);
  const contextual = a.status !== "skipped";
  const planned = Math.max(1, a.plannedEndMinute - a.plannedStartMinute);
  const [doneDur, setDoneDur] = useState(planned);
  const run = (action: TransitionAction) => {
    switch (action) {
      case "start":
        return ops.start(a);
      case "pause":
        return ops.pause(a);
      case "resume":
        return ops.resume(a);
      case "complete":
        return ops.complete(a);
      case "completeNow":
        return ops.completeNow(a, doneDur);
      case "skip":
        return ops.skip(a);
      case "reopen":
        return ops.reopen(a);
    }
  };
  const actions = allowedActions(a.status);

  return (
    <div>
      <div className="pb-3">
        <InlineEdit
          label="Title"
          wrap
          maxLength={120}
          value={a.title}
          onSave={async (value) => {
            if (!(await ops.update(a, { title: value }))) throw new Error("Couldn't save the title.");
            return value;
          }}
          className="text-[20px] font-medium"
        />
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[13px] text-muted-foreground">
          <StatusLabel status={a.status} />
          <span>{CATEGORY_LABEL[a.category as Category]}</span>
          {a.isFixed && <span>Fixed time</span>}
          {a.isOptional && <span>Optional</span>}
        </p>
      </div>

      <PlannedRow key={`${a.plannedStartMinute}-${a.plannedEndMinute}`} a={a} ops={ops} />
      <ActualRow a={a} date={date} tz={tz} ops={ops} />

      <Row label="Actions">
        <div className="flex flex-wrap items-center gap-2">
          {plannedCompletionWindow(a, date, tz, now) && (
            <Button variant="secondary" className={BTN} icon={<Check aria-hidden className="size-4" />}
              onClick={() => void ops.completeAsPlanned(a)} disabled={ops.pending}>
              Mark completed
            </Button>
          )}
          {contextual && isTrainingCategory(a.category) && (
            <StartSessionButton
              activityId={a.id}
              category={a.category}
              label={trainingActionLabel(a.category, a.status === "in_progress" || a.status === "paused" || a.trainingSessionId !== null)}
              variant="primary"
              className={BTN}
            />
          )}
          {contextual && mealType && (
            <Button variant="primary" className={BTN} icon={<Utensils aria-hidden className="size-4" />} onClick={() => router.push(mealLogHref(mealType, date))}>
              Log {MEAL_LABEL[mealType].toLowerCase()}
            </Button>
          )}
          {contextual && a.category === "check_in" && onCheckIn && (
            <Button variant="primary" className={BTN} icon={<ClipboardCheck aria-hidden className="size-4" />} onClick={() => onCheckIn(a)}>
              Check in
            </Button>
          )}
          {actions.map((action) => {
            const meta = ACTION_META[action];
            return (
              <Button key={action} variant={meta.variant} className={BTN} icon={meta.icon} onClick={() => void run(action)}>
                {meta.label}
              </Button>
            );
          })}
        </div>
        {actions.includes("completeNow") && (
          <div className="mt-3 max-w-56">
            <StepperInput label="Time it took" value={doneDur} onValueChange={setDoneDur} min={1} max={1440} step={5} largeStep={15} unit="min" variant="field" />
          </div>
        )}
      </Row>

      <Row label="Category">
        <Select
          label="Category"
          hideLabel
          options={CATEGORY_OPTIONS}
          value={a.category}
          onValueChange={(v) => void ops.update(a, { category: v as Category })}
        />
      </Row>

      <Row label="Notes">
        <InlineEdit
          label="Notes"
          wrap
          allowEmpty
          maxLength={2000}
          placeholder="Add a note"
          value={a.notes ?? ""}
          onSave={async (value) => {
            if (!(await ops.update(a, { notes: value === "" ? null : value }))) throw new Error("Couldn't save the note.");
            return value;
          }}
        />
      </Row>

      <div className="py-4">
        <Button variant="ghost" className={`${BTN} text-destructive`} icon={<Trash2 aria-hidden className="size-4" />} onClick={onDelete}>
          Delete activity
        </Button>
      </div>
    </div>
  );
}

/**
 * Activity detail: a bottom sheet on small screens, a side panel on desktop. History of
 * ActivityEvents is not shown: the day module exposes no read for them yet.
 */
export function ActivitySheet({
  activity,
  open,
  onOpenChange,
  date,
  tz,
  now,
  ops,
  onCheckIn,
}: {
  activity: ActivityView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  tz: string;
  now: Date;
  ops: ActivityOps;
  /** Opens the check-in sheet for a check-in activity (and completes it on save). */
  onCheckIn?: (a: ActivityView) => void;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Sheet
        open={open && activity !== null}
        onOpenChange={onOpenChange}
        side={desktop ? "right" : "bottom"}
        width={440}
        title="Activity"
      >
        {activity && <Detail a={activity} date={date} tz={tz} now={now} ops={ops} onDelete={() => setConfirming(true)} onCheckIn={onCheckIn} />}
      </Sheet>
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        size="sm"
        title="Delete this activity?"
        description={activity ? `"${activity.title}" will be removed from this day. The plan template is not changed.` : undefined}
        footer={({ close }) => (
          <>
            <Button variant="ghost" className={BTN} onClick={close}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              className={BTN}
              onClick={async () => {
                if (!activity) return;
                close();
                onOpenChange(false);
                await ops.remove(activity);
              }}
            >
              Delete
            </Button>
          </>
        )}
      />
    </>
  );
}
