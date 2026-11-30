"use client";

import { Download, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/button";
import { installMode, promptInstall, subscribeInstall } from "./install-store";

const KEY = "pulse-install-card-dismissed";
const IOS_STEPS = "Tap Share, then Add to Home Screen.";

// The one-time card's "dismissed" flag lives in localStorage (it can throw in private mode: then the card just shows again).
const dismissListeners = new Set<() => void>();
const subscribeDismissed = (onChange: () => void) => {
  dismissListeners.add(onChange);
  return () => void dismissListeners.delete(onChange);
};
const readDismissed = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
const writeDismissed = () => {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // ignore
  }
  dismissListeners.forEach((l) => l());
};

function useInstallMode() {
  return useSyncExternalStore(subscribeInstall, installMode, () => null);
}

/**
 * `row`: an "Install app" row for the Me hub. `card`: a dismissible one-time card for Today (remembered in
 * localStorage). Both show only when the app is installable and not already running as an installed app.
 */
export function InstallPrompt({ variant }: { variant: "row" | "card" }) {
  const mode = useInstallMode();
  // Hidden on the server and until the flag has been read.
  const dismissed = useSyncExternalStore(subscribeDismissed, readDismissed, () => true);

  if (!mode) return null;

  if (variant === "row") {
    return (
      <div className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-border py-3">
        <span className="min-w-0">
          <span className="block text-[15px]">Install app</span>
          <span className="block text-[12.5px] text-muted-foreground">{mode === "ios" ? IOS_STEPS : "Add PULSE to your home screen"}</span>
        </span>
        {mode === "prompt" && (
          <Button size="sm" onClick={() => void promptInstall()}>
            Install
          </Button>
        )}
      </div>
    );
  }

  if (dismissed) return null;
  const dismiss = writeDismissed;
  return (
    <section aria-label="Install PULSE" className="mb-6 flex items-start gap-3 rounded-2xl border border-border bg-card p-4">
      <Download aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium">Install PULSE</p>
        <p className="mt-0.5 text-[13px] text-muted-foreground">{mode === "ios" ? IOS_STEPS : "Open it from your home screen, full screen and offline-ready."}</p>
        {mode === "prompt" && (
          <Button size="sm" className="mt-3" onClick={() => void promptInstall()}>
            Install app
          </Button>
        )}
      </div>
      <button type="button" aria-label="Dismiss" onClick={dismiss} className="-mr-2 -mt-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
        <X className="size-4" />
      </button>
    </section>
  );
}
