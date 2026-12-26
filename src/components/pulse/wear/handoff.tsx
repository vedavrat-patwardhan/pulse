"use client";
import { Watch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import type { Offer } from "@/modules/gym/pulse-handoff";
import type { phoneStatus } from "@/modules/gym/live";

type Status = ReturnType<typeof phoneStatus>;
async function request(body: object): Promise<Status> {
  const response = await fetch("/api/android/workout", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Pulse-Player": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "Check your network and try again.");
  return value;
}

export function Handoff({ offer, pause, disabled }: { offer: Offer; pause: () => void; disabled?: boolean }) {
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const { id } = offer;
  const active = status?.status === "waiting" || status?.status === "running";
  useEffect(() => {
    if (!active) return;
    const dialog = ref.current;
    dialog?.showModal();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      dialog?.close();
    };
  }, [active]);
  useEffect(() => {
    if (busy) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (document.hidden) return;
      try {
        const next = await request({ id, action: "status" });
        if (stopped) return;
        if (next.status === "finished") {
          location.replace("/train/history/" + id + "?done=1");
          return;
        }
        if (active) setError("");
        setStatus(next);
      } catch {
        if (!stopped && active) setError("Waiting for the watch connection. You can continue recording on the watch.");
      } finally {
        if (!stopped && active) timer = setTimeout(refresh, 4000);
      }
    }
    const visible = () => {
      clearTimeout(timer);
      void refresh();
    };
    document.addEventListener("visibilitychange", visible);
    void refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [id, busy, active]);

  async function send() {
    if (
      active &&
      status.event &&
      !confirm("Take back control? Only sets completed on this phone will remain in Pulse.")
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (!active) pause();
      setStatus(
        await request(active ? { id, action: "cancel", transfer: status.transfer } : { ...offer, action: "offer" }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach Pulse.");
    } finally {
      setBusy(false);
    }
  }
  const event = status?.event;
  const age = Math.max(0, Math.floor((now - (status?.updated ?? now)) / 1000));
  return (
    <div className="mx-auto my-3 max-w-2xl">
      <Button
        variant="outline"
        className="min-h-11 w-full"
        icon={<Watch aria-hidden className="size-4" />}
        disabled={busy || disabled}
        onClick={send}
      >
        {busy ? "Connecting…" : "Send to watch"}
      </Button>
      {!active && error && (
        <p className="mt-2 text-sm" role="alert">
          {error}
        </p>
      )}
      {active && (
        <dialog
          ref={ref}
          onCancel={(e) => e.preventDefault()}
          className="m-auto w-[min(92vw,420px)] space-y-4 rounded-3xl border border-border bg-card p-6 text-foreground backdrop:bg-black/70"
        >
          <p className="font-medium text-primary">
            {!event
              ? "Ready for your watch"
              : age > 35
                ? "Last update " + age + "s ago"
                : event.paused
                  ? "Paused on watch"
                  : "Live on watch"}
          </p>
          <h2 className="font-display text-3xl">{event?.current || status.title}</h2>
          <p className="tabular-nums">
            {status.done + (event?.completed ?? 0)} of {status.done + status.remaining} sets done
            {event?.bpm && age <= 35 ? " · ♥ " + event.bpm + " bpm" : ""}
          </p>
          {event ? (
            <>
              <p className="text-xl tabular-nums">
                {event.remaining != null && age <= 35
                  ? Math.max(0, event.remaining - (event.paused ? 0 : age)) + "s"
                  : event.reps
                    ? event.reps + " reps"
                    : ""}
                {event.kg ? " · " + event.kg + " kg" : ""}
              </p>
              <p>Finish with Save &amp; sync on your watch. You can leave this screen while it records.</p>
            </>
          ) : (
            <p>
              Open Pulse on your paired watch, tap <strong>Continue from phone</strong> and start the remaining sets.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <a
            href="/train"
            className="block rounded-full bg-primary px-4 py-3 text-center font-medium text-primary-foreground"
          >
            Back to Train
          </a>
          <Button className="min-h-11 w-full" variant="outline" disabled={busy} onClick={send}>
            {event ? "Cancel watch handoff" : "Stay on phone"}
          </Button>
        </dialog>
      )}
    </div>
  );
}
