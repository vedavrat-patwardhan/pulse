"use client";

import { useRef, useState } from "react";
import { clearLocalData } from "@/offline/clear";

/** Clears this device's offline data, then submits the sign-out form. */
export function SignOutButton() {
  const ref = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      ref={ref}
      action="/auth/signout"
      method="post"
      className="py-3"
      onSubmit={async (e) => {
        if (busy) return;
        e.preventDefault();
        setBusy(true);
        await clearLocalData();
        ref.current?.submit();
      }}
    >
      <button
        type="submit"
        disabled={busy}
        className="inline-flex h-11 items-center rounded-md border border-border bg-card px-4 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
      >
        Sign out
      </button>
    </form>
  );
}
