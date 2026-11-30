"use client";

import * as React from "react";
import type { ActionResult } from "@/lib/action-result";

export type SaveState = { status: "idle" | "saving" | "saved" | "error"; message: string | null };

/**
 * Runs saves one after another, so each can use the version the previous one returned,
 * and reports one status for the lot ("Saving", "Saved" or the first error).
 * `onFailure` runs after a failed save so the caller can re-sync from the server.
 */
export function useSaveQueue(onFailure: () => void) {
  const chain = React.useRef<Promise<void>>(Promise.resolve());
  const pending = React.useRef(0);
  const failure = React.useRef<string | null>(null);
  const onFailureRef = React.useRef(onFailure);
  React.useEffect(() => {
    onFailureRef.current = onFailure;
  });
  const [state, setState] = React.useState<SaveState>({ status: "idle", message: null });

  const enqueue = React.useCallback((task: () => Promise<ActionResult<unknown>>) => {
    if (pending.current === 0) failure.current = null;
    pending.current += 1;
    setState({ status: "saving", message: null });
    chain.current = chain.current.then(async () => {
      let message: string | null = null;
      try {
        const res = await task();
        if (!res.ok) message = res.error;
      } catch {
        message = "Something went wrong. Please try again.";
      }
      pending.current -= 1;
      if (message) {
        failure.current ??= message;
        onFailureRef.current();
      }
      if (pending.current === 0) {
        setState(failure.current ? { status: "error", message: failure.current } : { status: "saved", message: null });
      }
    });
  }, []);

  return { state, enqueue };
}

/** Runs the latest `fn` for a key after `delay` ms of quiet, and flushes anything waiting on unmount. */
export function useDebouncedSchedule(delay = 450) {
  const timers = React.useRef(new Map<string, { id: number; fn: () => void }>());
  const schedule = React.useCallback(
    (key: string, fn: () => void) => {
      const prev = timers.current.get(key);
      if (prev) window.clearTimeout(prev.id);
      const id = window.setTimeout(() => {
        timers.current.delete(key);
        fn();
      }, delay);
      timers.current.set(key, { id, fn });
    },
    [delay],
  );
  React.useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((t) => {
        window.clearTimeout(t.id);
        t.fn();
      });
      pending.clear();
    };
  }, []);
  return schedule;
}
