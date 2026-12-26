"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/button";
import { androidRequest, ANDROID_RESUMED, inPulseAndroid } from "../android-bridge";

type Status = {
  available: boolean;
  connected: boolean;
  allowed: string[];
  failures: number;
  written?: boolean;
  steps?: Record<string, number>;
  weight?: number[];
  resting_hr?: number[];
};
type Workout = { id: string; version: number; heart: number[][] };
const command = (owner: string, action: string, extra: object = {}) =>
  androidRequest<Status>("healthConnect", { ...extra, owner, action }, action === "connect" ? 120000 : 30000);
const active = new Map<string, Promise<string>>();
const last = new Map<string, number>();

async function exchange(owner: string, tz: string) {
  const state = await command(owner, "read", { tz });
  if (!state?.connected || !state.allowed.length) throw Error();
  const canWrite = state.allowed.includes("WRITE_EXERCISE");
  const heart = state.allowed.includes("WRITE_HEART_RATE");
  const response = await fetch("/api/android/health", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pulse-Owner": owner },
    body: JSON.stringify({
      steps: state.steps,
      weight: state.weight,
      resting_hr: state.resting_hr,
      export: canWrite,
    }),
  });
  if (!response.ok) throw Error();
  const { workouts } = (await response.json()) as { workouts: Workout[] };
  let failures = state.failures;
  let writes = 0;
  for (const w of workouts) {
    const key = "pulse:hc:" + owner + ":" + w.id;
    const version = w.version + "-" + heart;
    if (localStorage.getItem(key) === version) continue;
    const result = await command(owner, "write", w);
    if (!result?.written) {
      failures++;
      continue;
    }
    localStorage.setItem(key, version);
    writes++;
  }
  if (!failures) last.set(owner, Date.now());
  const counts = [
    state.steps && Object.keys(state.steps).length + " step days",
    state.weight && "weight",
    state.resting_hr && "resting heart rate",
    canWrite && writes + " new workout exports",
  ].filter(Boolean);
  return (
    (failures ? "Partial sync. Check permissions and retry. " : "Sync complete. ") +
    (counts.join(" · ") || "No recent readings.")
  );
}

function sync(owner: string, tz: string) {
  const task = active.get(owner);
  if (task) return task;
  const next = exchange(owner, tz).finally(() => active.delete(owner));
  active.set(owner, next);
  return next;
}

export function HealthAutoSync({ owner, tz }: { owner: string; tz: string }) {
  useEffect(() => {
    if (!inPulseAndroid()) return;
    let stopped = false;
    const check = async () => {
      if (document.hidden || !navigator.onLine || Date.now() - (last.get(owner) ?? 0) < 60000) return;
      const state = await command(owner, "status");
      if (!stopped && state?.connected && state.allowed.length) await sync(owner, tz).catch(() => {});
    };
    void check();
    window.addEventListener(ANDROID_RESUMED, check);
    window.addEventListener("online", check);
    const timer = setInterval(check, 300000);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener(ANDROID_RESUMED, check);
      window.removeEventListener("online", check);
    };
  }, [owner, tz]);
  return null;
}

export function HealthConnect({ owner, tz }: { owner: string; tz: string }) {
  const [state, set] = useState<Status>();
  const [message, say] = useState("");
  const [busy, working] = useState(false);
  useEffect(() => {
    const refresh = () => {
      void command(owner, "status").then(set);
    };
    refresh();
    window.addEventListener(ANDROID_RESUMED, refresh);
    return () => window.removeEventListener(ANDROID_RESUMED, refresh);
  }, [owner]);
  async function run(action: string) {
    working(true);
    say("");
    try {
      const result = await command(owner, action);
      set(result);
      if (!result) throw Error();
      if (action === "settings") return;
      if (action === "disconnect") {
        say("Disconnected. Existing data was kept.");
        return;
      }
      if (!result.connected || !result.allowed.length) {
        say("Choose permissions in Health Connect to start syncing.");
        return;
      }
      say(await sync(owner, tz));
    } catch {
      say("Sync did not finish. Check your connection and Health Connect permissions, then try again.");
    } finally {
      working(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-5">
      <h2 className="font-display text-2xl">Health Connect</h2>
      <p className="text-sm text-muted-foreground">
        Import the last seven days of step totals, latest weight and resting heart rate. Export up to 20 recent
        completed workouts and available heart rate samples. Pulse syncs while the app is open.
      </p>
      {state?.available ? (
        <>
          {state.connected && <p className="text-sm">{state.allowed.length} of 5 permissions granted</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => run(state.connected ? "status" : "connect")}>
              {busy ? "Working…" : state.connected ? "Sync now" : "Connect"}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => run("settings")}>
              Permissions
            </Button>
            {state.connected && (
              <Button variant="outline" disabled={busy} onClick={() => run("disconnect")}>
                Disconnect
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm">Open the updated Pulse Android app on Android 14 or later.</p>
      )}
      <p className="text-sm" role="status">
        {message}
      </p>
    </section>
  );
}
