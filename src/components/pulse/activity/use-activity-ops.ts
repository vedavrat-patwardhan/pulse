"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useOptimistic, useTransition } from "react";
import {
  addActivityTodayAction,
  completeActivityAction,
  completeAsPlannedAction,
  completeNowAction,
  correctActivityTimesAction,
  deleteActivityTodayAction,
  pauseActivityAction,
  reopenActivityAction,
  rescheduleActivityTodayAction,
  resolveOverdueAction,
  resumeActivityAction,
  skipActivityAction,
  startActivityAction,
  updateActivityAction,
} from "@/app/(app)/today/actions";
import { toast } from "@/components/toast-stack";
import type { ActionResult } from "@/lib/action-result";
import { usePendingOps } from "@/offline/hooks";
import { mutate, type MutationResult } from "@/offline/mutate";
import type { QueuedOp } from "@/offline/types";
import type { OverdueAction } from "@/modules/day/domain/overdue";
import type { AddActivityInput, CorrectActivityTimesInput, UpdateActivityInput } from "@/modules/day";
import {
  reduceOptimistic,
  type ActivityView,
  type OptimisticAction,
  type OptimisticEvent,
} from "../today/activity-model";

const ACTIVITY_OP_NAMES = ["activity.start", "activity.pause", "activity.resume", "activity.complete",
  "activity.completeNow", "activity.completeAsPlanned", "activity.skip", "activity.reopen"] as const;
type ActivityOpName = (typeof ACTIVITY_OP_NAMES)[number];
type QueuedKind = ActivityOpName extends `activity.${infer Kind}` ? Kind : never;
const ACTIVITY_OPS = new Set<string>(ACTIVITY_OP_NAMES);
const isActivityOp = (op: QueuedOp) => ACTIVITY_OPS.has(op.name);

/** Replays the state changes saved on this device (not synced yet) over what the server sent. */
function withPending(list: ActivityView[], pending: QueuedOp[], date: string, tz: string): ActivityView[] {
  return pending.reduce((acc, op) => {
    const id = String(op.payload.id);
    const at = new Date(typeof op.payload.at === "string" ? op.payload.at : op.createdAt);
    const kind = op.name.slice("activity.".length) as QueuedKind;
    const action: OptimisticAction =
      kind === "completeNow" ? { kind, durationMin: typeof op.payload.durationMin === "number" ? op.payload.durationMin : undefined }
        : kind === "completeAsPlanned" ? { kind, date, tz } : { kind };
    return reduceOptimistic(acc, { id, action }, at);
  }, list);
}

export type ActivityPatch = UpdateActivityInput["patch"];

/** Every mutation resolves to `true` on success. Failures are already toasted. */
export type ActivityOps = {
  pending: boolean;
  start: (a: ActivityView) => Promise<boolean>;
  pause: (a: ActivityView) => Promise<boolean>;
  resume: (a: ActivityView) => Promise<boolean>;
  complete: (a: ActivityView) => Promise<boolean>;
  completeNow: (a: ActivityView, durationMin?: number) => Promise<boolean>;
  completeAsPlanned: (a: ActivityView) => Promise<boolean>;
  skip: (a: ActivityView) => Promise<boolean>;
  reopen: (a: ActivityView) => Promise<boolean>;
  reschedule: (a: ActivityView, startMinute: number, endMinute: number) => Promise<boolean>;
  correctTimes: (a: ActivityView, times: Omit<CorrectActivityTimesInput, "id" | "baseVersion">) => Promise<boolean>;
  update: (a: ActivityView, patch: ActivityPatch) => Promise<boolean>;
  remove: (a: ActivityView) => Promise<boolean>;
  add: (input: AddActivityInput) => Promise<boolean>;
  /** Catch-up: mark earlier activities done or skipped in one transaction. */
  resolveOverdue: (date: string, items: { activity: ActivityView; action: OverdueAction }[]) => Promise<boolean>;
};

/**
 * Optimistic activity list plus every mutation the Today screen offers. The optimistic layer is
 * dropped once the transition settles and the revalidated props arrive; a "conflict" refreshes.
 */
export function useActivityOps(activities: ActivityView[], date: string, tz: string): { activities: ActivityView[]; ops: ActivityOps } {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const pendingOps = usePendingOps(isActivityOp);
  const withQueued = useMemo(() => withPending(activities, pendingOps, date, tz), [activities, pendingOps, date, tz]);
  const [optimistic, applyOptimistic] = useOptimistic(withQueued, (list, event: OptimisticEvent) =>
    reduceOptimistic(list, event),
  );

  const run = useCallback(
    <T,>(event: OptimisticEvent | OptimisticEvent[] | null, call: () => Promise<ActionResult<T> | MutationResult<T>>) =>
      new Promise<boolean>((resolve) => {
        startTransition(async () => {
          if (event) for (const e of Array.isArray(event) ? event : [event]) applyOptimistic(e);
          let ok = false;
          try {
            const res = await call();
            if (res.ok) ok = true;
            else if (res.code === "conflict") {
              toast("Changed elsewhere — refreshed");
              router.refresh();
            } else toast(res.error, { type: "error" });
          } catch {
            toast("Couldn't reach the server. Try again.", { type: "error" });
          }
          resolve(ok);
        });
      }),
    [applyOptimistic, router],
  );

  const ops = useMemo<ActivityOps>(() => {
    const ref = (a: ActivityView) => ({ id: a.id, baseVersion: a.version });
    // Transitions carry the tap time so a replay after syncing keeps the real time.
    const tref = (a: ActivityView) => ({ ...ref(a), at: new Date().toISOString() });
    // Online: the server action. Offline (or behind queued work): saved on this device, synced later.
    const queued = <I extends { id: string; baseVersion: number }>(
      name: ActivityOpName,
      input: I,
      action: (input: I) => Promise<ActionResult<unknown>>,
    ) => mutate({ name, payload: input, fallback: undefined as unknown }, () => action(input));
    const opt = (a: ActivityView, action: OptimisticAction): OptimisticEvent => ({ id: a.id, action });
    return {
      pending,
      start: (a) => run(opt(a, { kind: "start" }), () => queued("activity.start", tref(a), startActivityAction)),
      pause: (a) => run(opt(a, { kind: "pause" }), () => queued("activity.pause", tref(a), pauseActivityAction)),
      resume: (a) => run(opt(a, { kind: "resume" }), () => queued("activity.resume", tref(a), resumeActivityAction)),
      complete: (a) => run(opt(a, { kind: "complete" }), () => queued("activity.complete", tref(a), completeActivityAction)),
      completeNow: (a, durationMin) =>
        run(opt(a, { kind: "completeNow", durationMin }), () =>
          queued("activity.completeNow", { ...tref(a), ...(durationMin !== undefined ? { durationMin } : {}) }, completeNowAction),
        ),
      completeAsPlanned: (a) => run(opt(a, { kind: "completeAsPlanned", date, tz }), () =>
        queued("activity.completeAsPlanned", ref(a), completeAsPlannedAction),
      ),
      skip: (a) => run(opt(a, { kind: "skip" }), () => queued("activity.skip", tref(a), skipActivityAction)),
      reopen: (a) => run(opt(a, { kind: "reopen" }), () => queued("activity.reopen", tref(a), reopenActivityAction)),
      reschedule: (a, startMinute, endMinute) =>
        run(opt(a, { kind: "reschedule", startMinute, endMinute }), () =>
          rescheduleActivityTodayAction({ ...ref(a), startMinute, endMinute, reason: "manual" }),
        ),
      correctTimes: (a, times) => run(null, () => correctActivityTimesAction({ ...ref(a), ...times })),
      update: (a, patch) => {
        const view: Partial<Pick<ActivityView, "title" | "notes" | "category">> = {};
        if (patch.title !== undefined) view.title = patch.title;
        if (patch.notes !== undefined) view.notes = patch.notes;
        if (patch.category !== undefined) view.category = patch.category;
        return run(opt(a, { kind: "update", patch: view }), () => updateActivityAction({ ...ref(a), patch }));
      },
      remove: (a) =>
        run({ id: a.id, action: { kind: "remove" } }, () => deleteActivityTodayAction(ref(a))),
      add: (input) => run(null, () => addActivityTodayAction(input)),
      resolveOverdue: (date, items) =>
        run(
          items.map(({ activity, action }) => opt(activity, action === "done" ? { kind: "completeNow" } : { kind: "skip" })),
          () =>
            resolveOverdueAction({
              localDate: date,
              items: items.map(({ activity, action }) => ({ id: activity.id, baseVersion: activity.version, action })),
            }),
        ),
    };
  }, [date, pending, run, tz]);

  return { activities: optimistic, ops };
}
