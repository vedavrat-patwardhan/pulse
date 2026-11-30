"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/toast-stack";
import type { ActionResult } from "@/lib/action-result";

/**
 * Runs a server action and handles its failure the same way everywhere: a "conflict" toasts and
 * refreshes, anything else toasts the message. Resolves to the data on success, null on failure.
 */
export function useBodyRunner() {
  const router = useRouter();
  return useCallback(
    async <T,>(call: () => Promise<ActionResult<T>>): Promise<T | null> => {
      try {
        const res = await call();
        if (res.ok) return res.data;
        if (res.code === "conflict") {
          toast("Changed elsewhere, refreshed");
          router.refresh();
        } else toast.error(res.error);
      } catch {
        toast.error("Couldn't reach the server. Try again.");
      }
      return null;
    },
    [router],
  );
}

type Entry<T> = { data: T; error?: undefined } | { data?: undefined; error: string };

/**
 * Loads data by key (stale-while-revalidate): shows what it has for the key, fetches when the key
 * changes, and `reload()` fetches the current key again after a mutation. `loading` is true until
 * the key has a first result. Gaps in the data are the caller's business, not hidden here.
 */
export function useKeyedData<T>(key: string, load: () => Promise<ActionResult<T>>, seed?: { key: string; data: T }) {
  const [cache, setCache] = useState<Record<string, Entry<T>>>(() => (seed ? { [seed.key]: { data: seed.data } } : {}));
  const [tick, setTick] = useState(0);
  const fetched = useRef<Set<string>>(new Set(seed ? [seed.key] : []));

  useEffect(() => {
    if (fetched.current.has(key)) return;
    fetched.current.add(key);
    load()
      .then((res) => setCache((c) => ({ ...c, [key]: res.ok ? { data: res.data } : { error: res.error } })))
      .catch(() => setCache((c) => ({ ...c, [key]: { error: "Couldn't reach the server. Try again." } })));
  }, [key, tick, load]);

  const reload = useCallback(() => {
    fetched.current.clear();
    setTick((t) => t + 1);
  }, []);

  const entry = cache[key];
  return { data: entry?.data ?? null, error: entry?.error ?? null, loading: entry === undefined, reload };
}
