"use client";

import { uuidv7 } from "uuidv7";
import { openDexieOrNull } from "./dexie-store";
import { SyncEngine } from "./engine";
import { withSyncLock } from "./lock";
import { ResilientStore } from "./storage";

const POLL_MS = 60_000;
const CHANNEL = "pulse-sync";

let engine: SyncEngine | null = null;
let running = 0;
let teardown: (() => void) | null = null;

/** The browser singleton. Never call on the server. */
export function getEngine(): SyncEngine {
  if (!engine) {
    let channel: BroadcastChannel | null = null;
    try {
      channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
    } catch {
      channel = null;
    }
    const e = new SyncEngine({
      openStore: async () => new ResilientStore(await openDexieOrNull()),
      fetch: (...args) => fetch(...args),
      now: () => Date.now(),
      isOnline: () => navigator.onLine,
      uuid: () => uuidv7(),
      withLock: withSyncLock,
      broadcast: (m) => channel?.postMessage(m),
    });
    if (channel) channel.onmessage = () => void e.reload();
    engine = e;
  }
  return engine;
}

/**
 * Starts the foreground triggers (online, focus, interval). Ref-counted: the shell mounts several
 * status pills and only the first starts the listeners. Background Sync is deliberately not used.
 */
export function startSync(opts: { onSynced: () => void; onConflicts: (n: number) => void }): () => void {
  const e = getEngine();
  e.onSynced = opts.onSynced;
  e.onConflicts = opts.onConflicts;
  if (running++ === 0) {
    void e.init().then(() => {
      e.setOnline(navigator.onLine);
      e.scheduleFlush(0);
    });
    const onOnline = () => e.setOnline(true);
    const onOffline = () => e.setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") e.scheduleFlush(0);
    };
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") e.scheduleFlush(0);
    }, POLL_MS);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    teardown = () => {
      clearInterval(timer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
      e.dispose();
    };
  }
  return () => {
    if (--running === 0) {
      teardown?.();
      teardown = null;
    }
  };
}
