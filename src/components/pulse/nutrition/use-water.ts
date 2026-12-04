"use client";

import { useCallback, useMemo, useOptimistic, useTransition } from "react";
import { uuidv7 } from "uuidv7";
import { logWaterAction, undoWaterAction } from "@/app/(app)/nutrition/actions";
import { toast } from "@/components/toast-stack";
import { todayIn } from "@/lib/time";
import type { WaterLogView } from "@/modules/nutrition/types";
import { usePendingOps } from "@/offline/hooks";
import { mutate } from "@/offline/mutate";
import type { QueuedOp } from "@/offline/types";

type Event = { type: "add"; log: WaterLogView } | { type: "remove"; id: string };

const isWaterOp = (op: QueuedOp) => op.name === "water.log" || op.name === "water.undo";

/** Server logs plus changes saved on this device but not synced yet, so offline taps stay visible. */
function withPending(server: WaterLogView[], pending: QueuedOp[], date: string | undefined, tz: string | undefined): WaterLogView[] {
  let list = server;
  for (const op of pending) {
    const id = String(op.payload.id);
    if (op.name === "water.log") {
      if (!list.some((l) => l.id === id)) {
        const at = typeof op.payload.at === "string" ? op.payload.at : new Date(op.createdAt).toISOString();
        if (date && tz && todayIn(tz, new Date(at)) !== date) continue;
        list = [...list, { id, amountMl: Number(op.payload.amountMl), loggedAt: at }];
      }
    } else list = list.filter((l) => l.id !== id);
  }
  return list;
}

/**
 * Optimistic water log list. `log(ml)` appends instantly and rejects (after toasting) if the server
 * refuses; `undo(id)` removes. The optimistic layer drops once the revalidated props arrive.
 */
export function useWater(serverLogs: WaterLogView[], date?: string, tz?: string) {
  const [, startTransition] = useTransition();
  const pendingOps = usePendingOps(isWaterOp);
  const base = useMemo(() => withPending(serverLogs, pendingOps, date, tz), [serverLogs, pendingOps, date, tz]);
  const [logs, apply] = useOptimistic(base, (list, e: Event) =>
    e.type === "add" ? [...list, e.log] : list.filter((l) => l.id !== e.id),
  );
  const totalMl = logs.reduce((n, l) => n + l.amountMl, 0);

  const log = useCallback(
    (amountMl: number, at = new Date().toISOString()) =>
      new Promise<void>((resolve, reject) => {
        const id = uuidv7();
        startTransition(async () => {
          apply({ type: "add", log: { id, amountMl, loggedAt: at } });
          try {
            const res = await mutate(
              { name: "water.log", payload: { id, amountMl, at }, fallback: undefined },
              () => logWaterAction({ id, amountMl, at }),
            );
            if (res.ok) resolve();
            else {
              toast(res.error, { type: "error" });
              reject(new Error(res.error));
            }
          } catch (err) {
            toast("Couldn't reach the server. Try again.", { type: "error" });
            reject(err instanceof Error ? err : new Error("failed"));
          }
        });
      }),
    [apply],
  );

  const undo = useCallback(
    (id: string) =>
      new Promise<void>((resolve, reject) => {
        startTransition(async () => {
          apply({ type: "remove", id });
          try {
            const res = await mutate({ name: "water.undo", payload: { id }, fallback: undefined }, () => undoWaterAction({ id }));
            if (res.ok) resolve();
            else {
              toast(res.error, { type: "error" });
              reject(new Error(res.error));
            }
          } catch (err) {
            toast("Couldn't reach the server. Try again.", { type: "error" });
            reject(err instanceof Error ? err : new Error("failed"));
          }
        });
      }),
    [apply],
  );

  const undoLast = useCallback(() => {
    const last = logs[logs.length - 1];
    return last ? undo(last.id) : Promise.resolve();
  }, [logs, undo]);

  return { logs, totalMl, log, undo, undoLast };
}
