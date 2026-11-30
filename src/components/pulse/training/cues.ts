"use client";

// Short audio and haptic cues for timers. Everything is feature-detected and failure-safe.

let ctx: AudioContext | null = null;

/** Call from a user gesture (a tap) so a later cue is allowed to play. */
export function primeAudio(): void {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    // audio unavailable
  }
}

/** One or more short tones. */
export function beep(times = 1): void {
  try {
    if (!ctx || ctx.state !== "running") return;
    const c = ctx;
    for (let i = 0; i < times; i++) {
      const start = c.currentTime + i * 0.25;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    }
  } catch {
    // ignore
  }
}

export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
  } catch {
    // ignore
  }
}

/** Sound and vibration together. */
export function cue(kind: "tick" | "change" | "done" = "change"): void {
  if (kind === "done") {
    beep(3);
    vibrate([200, 100, 200, 100, 300]);
  } else if (kind === "change") {
    beep(2);
    vibrate([180, 80, 180]);
  } else {
    beep(1);
    vibrate(120);
  }
}

export function readStored<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: unknown | null): void {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage unavailable
  }
}
