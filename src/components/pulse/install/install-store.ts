"use client";

// "Install PULSE": captures the browser's install prompt as soon as the app shell loads (the event fires once,
// early), so any screen can offer it later. Chrome/Edge/Android give `beforeinstallprompt`; iOS Safari gives
// nothing, so it gets "Share, then Add to Home Screen" instructions instead.

type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export type InstallMode = "prompt" | "ios" | null;

const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const iosSafari = () => /iPad|iPhone|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);

export const subscribeInstall = (onChange: () => void) => {
  listeners.add(onChange);
  return () => void listeners.delete(onChange);
};

/** A primitive, so it is a stable snapshot. Null when installed, running standalone, or not installable here. */
export function installMode(): InstallMode {
  if (installed || standalone()) return null;
  if (deferred) return "prompt";
  return iosSafari() ? "ios" : null;
}

export async function promptInstall(): Promise<void> {
  const event = deferred;
  if (!event) return;
  await event.prompt();
  await event.userChoice.catch(() => undefined);
  deferred = null; // a captured prompt can be used once
  emit();
}
