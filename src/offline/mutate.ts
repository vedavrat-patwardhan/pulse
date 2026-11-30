"use client";

import { useCallback } from "react";
import { toast } from "@/components/toast-stack";
import type { ActionResult } from "@/lib/action-result";
import type { OpName } from "@/modules/sync/envelope";
import { getEngine } from "./client";

/** An ActionResult that may carry `queued: true`: the change is saved on this device and will sync. */
export type MutationResult<T> = ActionResult<T> & { queued?: true };

export type MutateSpec<F> = {
  name: OpName;
  /** Exactly what the server action takes (client-generated ids included): it is replayed as-is. */
  payload: Record<string, unknown>;
  /** What the caller sees as `data` when the change was queued instead of applied. */
  fallback: F;
};

/**
 * Offline-aware write. Online: runs the server action; domain errors (conflict/invalid) come back
 * exactly as before and are never queued. Offline, behind queued work (to keep order), or when the
 * call itself fails (network): the op is queued with the same ids, so replaying it is idempotent.
 */
export async function mutate<T, F = T>(spec: MutateSpec<F>, call: () => Promise<ActionResult<T>>): Promise<MutationResult<T | F>> {
  const engine = getEngine();
  const queue = async (): Promise<MutationResult<T | F>> => {
    await engine.enqueue(spec.name, spec.payload);
    toast("Saved on this device. It will sync when you're back online.", { type: "info", id: "offline-saved" });
    return { ok: true, data: spec.fallback, queued: true };
  };
  if (typeof navigator !== "undefined" && !navigator.onLine) return queue();
  if (engine.hasUnsent()) return queue();
  try {
    return await call();
  } catch {
    // Network failure (the action never answered). Unexpected server faults come back as ok:false instead.
    return queue();
  }
}

/** `mutate` bound to one op name. */
export function useOfflineMutation(name: OpName) {
  return useCallback(
    <T, F = T>(payload: Record<string, unknown>, call: () => Promise<ActionResult<T>>, fallback: F) =>
      mutate<T, F>({ name, payload, fallback }, call),
    [name],
  );
}
