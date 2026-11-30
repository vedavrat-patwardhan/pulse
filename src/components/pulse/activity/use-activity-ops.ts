"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useOptimistic, useTransition } from "react";
import {
  addActivityTodayAction,
  completeActivityAction,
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
import type { OverdueAction } from "@/modules/day/domain/overdue";
import type { AddActivityInput, CorrectActivityTimesInput, UpdateActivityInput } from "@/modules/day";
import {
  reduceOptimistic,
  type ActivityView,
  type OptimisticAction,
  type OptimisticEvent,
} from "../today/activity-model";

export type ActivityPatch = UpdateActivityInput["patch"];

/** Every mutation resolves to `true` on success. Failures are already toasted. */
export type ActivityOps = {
  pending: boolean;
  start: (a: ActivityView) => Promise<boolean>;
  pause: (a: ActivityView) => Promise<boolean>;
  resume: (a: ActivityView) => Promise<boolean>;
  complete: (a: ActivityView) => Promise<boolean>;
  completeNow: (a: ActivityView, durationMin?: number) => Promise<boolean>;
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
export function useActivityOps(activities: ActivityView[]): { activities: ActivityView[]; ops: ActivityOps } {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimistic, applyOptimistic] = useOptimistic(activities, (list, event: OptimisticEvent) =>
    reduceOptimistic(list, event),
  );

  const run = useCallback(
    <T,>(event: OptimisticEvent | OptimisticEvent[] | null, call: () => Promise<ActionResult<T>>) =>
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
    const opt = (a: ActivityView, action: OptimisticAction): OptimisticEvent => ({ id: a.id, action });
    return {
      pending,
      start: (a) => run(opt(a, { kind: "start" }), () => startActivityAction(ref(a))),
      pause: (a) => run(opt(a, { kind: "pause" }), () => pauseActivityAction(ref(a))),
      resume: (a) => run(opt(a, { kind: "resume" }), () => resumeActivityAction(ref(a))),
      complete: (a) => run(opt(a, { kind: "complete" }), () => completeActivityAction(ref(a))),
      completeNow: (a, durationMin) =>
        run(opt(a, { kind: "completeNow", durationMin }), () => completeNowAction({ ...ref(a), durationMin })),
      skip: (a) => run(opt(a, { kind: "skip" }), () => skipActivityAction(ref(a))),
      reopen: (a) => run(opt(a, { kind: "reopen" }), () => reopenActivityAction(ref(a))),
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
  }, [pending, run]);

  return { activities: optimistic, ops };
}
