"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "@/components/toast-stack";
import type { ActionResult } from "@/lib/action-result";

/**
 * Runs a server action and reports failures like Today does: a conflict refreshes and says so,
 * anything else toasts the message. Resolves to the data, or null when it failed.
 */
export function useTrainAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const run = useCallback(
    async <T,>(call: () => Promise<ActionResult<T>>, opts: { refresh?: boolean } = {}): Promise<T | null> => {
      setPending(true);
      try {
        const res = await call();
        if (res.ok) {
          if (opts.refresh) router.refresh();
          return res.data;
        }
        if (res.code === "conflict") {
          toast("Changed elsewhere — refreshed");
          router.refresh();
        } else toast(res.error, { type: "error" });
        return null;
      } catch {
        toast("Couldn't reach the server. Try again.", { type: "error" });
        return null;
      } finally {
        setPending(false);
      }
    },
    [router],
  );
  return { run, pending, router };
}
