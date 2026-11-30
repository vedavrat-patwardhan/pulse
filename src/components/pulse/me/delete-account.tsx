"use client";

import Link from "next/link";
import { useState } from "react";
import { HoldToConfirm } from "@/components/hold-to-confirm";
import { deleteAccountAction } from "@/app/(app)/me/actions";

/** Danger zone: typed email + hold to confirm. On success the server action redirects to /login. */
export function DeleteAccount({ email }: { email: string }) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  return (
    <div className="space-y-3 py-3">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        Deleting your account permanently removes your profile, plans, logs, photos and settings. This can&apos;t be undone.{" "}
        <Link href="/me/export" className="underline underline-offset-2">
          Download your data first
        </Link>
        .
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="confirm-delete-email" className="text-sm font-medium">
          Type <span className="font-mono text-[13px]">{email}</span> to confirm
        </label>
        <input
          id="confirm-delete-email"
          type="email"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="h-11 w-full rounded-lg border border-input bg-card px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      <HoldToConfirm
        disabled={!matches}
        duration={2000}
        labels={{ idle: "Hold to delete account", holding: "Keep holding", pending: "Deleting", success: "Deleted", error: "Hold to retry" }}
        onConfirm={async () => {
          setError(null);
          const res = await deleteAccountAction({ confirmEmail: typed });
          if (res && !res.ok) {
            setError(res.error);
            throw new Error(res.error);
          }
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
