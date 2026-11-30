"use client";

import { useEffect } from "react";

/**
 * Keeps `--tempo-vvh` (visible height), `--tempo-vvt` (its offset from the top) and `--tempo-sab` (bottom safe
 * area, 0 while the on-screen keyboard is up) on the root element, so the chat can size itself to what is actually
 * visible above the keyboard. `onChange` fires after each resize (used to keep the latest message in view).
 */
export function useVisualViewport(enabled: boolean, onChange?: () => void) {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!enabled || !vv) return;
    const root = document.documentElement;
    const apply = () => {
      const keyboard = window.innerHeight - vv.height - vv.offsetTop > 80;
      root.style.setProperty("--tempo-vvh", `${Math.round(vv.height)}px`);
      root.style.setProperty("--tempo-vvt", `${Math.round(vv.offsetTop)}px`);
      root.style.setProperty("--tempo-sab", keyboard ? "0px" : "env(safe-area-inset-bottom)");
      onChange?.();
    };
    apply();
    vv.addEventListener("resize", apply);
    vv.addEventListener("scroll", apply);
    return () => {
      vv.removeEventListener("resize", apply);
      vv.removeEventListener("scroll", apply);
      for (const k of ["--tempo-vvh", "--tempo-vvt", "--tempo-sab"]) root.style.removeProperty(k);
    };
  }, [enabled, onChange]);
}
