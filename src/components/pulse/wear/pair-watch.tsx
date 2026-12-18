"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { issueWatchPairingAction, revokeWatchAction } from "@/app/(app)/me/wear/actions";
import { Button } from "@/components/button";

type Watch = { id: string; created: string; expires: string };

export function PairWatch({ watches }: { watches: Watch[] }) {
  const [pair, setPair] = useState<{ code: string; expiresAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5" aria-labelledby="pair-watch">
        <div>
          <h2 id="pair-watch" className="font-display text-2xl">Pair your watch</h2>
          <p className="mt-1 text-sm text-muted-foreground">Open Pulse on your Wear OS watch, tap Connect to Pulse, and enter the code below. For an older pairing, tap Pair to sync workouts.</p>
          <p className="mt-2 text-sm text-muted-foreground">Pairing lets the watch download workouts and reminders and upload saved workouts, including heart-rate samples. Saving a planned workout completes its unchanged timeline entry. Tempo can use summaries and set details for coaching.</p>
        </div>
        <Button className="min-h-11" loading={pending} onClick={() => start(async () => {
          setError(null);
          const result = await issueWatchPairingAction();
          if (result.ok) setPair(result.data);
          else setError(result.error);
        })}>{pair ? "Generate a new code" : "Generate pairing code"}</Button>
        {pair && (
          <div className="space-y-1 rounded-xl bg-muted p-3" aria-live="polite">
            <p className="break-words font-mono text-2xl font-semibold tracking-wider">{pair.code}</p>
            <p className="text-xs text-muted-foreground">Single use. Expires at {new Date(pair.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>
      <section className="rounded-2xl border border-border bg-card p-5" aria-labelledby="connected-watches">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 id="connected-watches" className="font-display text-2xl">Connected watches</h2>
          <Button variant="outline" onClick={() => router.refresh()}>Refresh</Button>
        </div>
        {watches.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No active watch connections.</p> : (
          <ul className="mt-2 divide-y divide-border">
            {watches.map((watch) => (
              <li key={watch.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">Wear OS watch</p>
                  <p className="text-sm text-muted-foreground">Paired {watch.created} · Expires {watch.expires}</p>
                </div>
                <Button variant="outline" disabled={pending} onClick={() => start(async () => {
                  setError(null);
                  const result = await revokeWatchAction(watch.id);
                  if (!result.ok) setError(result.error);
                })}>Disconnect</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
