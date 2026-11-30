"use client";

import { useCallback, useOptimistic, useTransition } from "react";
import { uuidv7 } from "uuidv7";
import { logWaterAction, undoWaterAction } from "@/app/(app)/nutrition/actions";
import { toast } from "@/components/toast-stack";
import type { WaterLogView } from "@/modules/nutrition/types";

type Event = { type: "add"; log: WaterLogView } | { type: "remove"; id: string };

/**
 * Optimistic water log list. `log(ml)` appends instantly and rejects (after toasting) if the server
 * refuses; `undo(id)` removes. The optimistic layer drops once the revalidated props arrive.
 */
export function useWater(serverLogs: WaterLogView[]) {
  const [, startTransition] = useTransition();
  const [logs, apply] = useOptimistic(serverLogs, (list, e: Event) =>
    e.type === "add" ? [...list, e.log] : list.filter((l) => l.id !== e.id),
  );
  const totalMl = logs.reduce((n, l) => n + l.amountMl, 0);

  const log = useCallback(
    (amountMl: number) =>
      new Promise<void>((resolve, reject) => {
        const id = uuidv7();
        startTransition(async () => {
          apply({ type: "add", log: { id, amountMl, loggedAt: new Date().toISOString() } });
          try {
            const res = await logWaterAction({ id, amountMl });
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
            const res = await undoWaterAction({ id });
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
