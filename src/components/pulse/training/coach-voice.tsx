"use client";

import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { androidRequest, inPulseAndroid } from "../android-bridge";
import { primeAudio } from "./cues";

type Phase = {
  key: string;
  name: string;
  startedAt: number;
  seconds: number | null;
  rest?: boolean;
  next?: string;
  remainingSets?: number;
  pacing?: { inSec: number; outSec: number };
};

export function workoutCue(phase: Phase, second: number) {
  if (second < 0 || (phase.seconds != null && second >= phase.seconds)) return null;
  if (phase.rest) {
    if (second === 0 && phase.seconds != null && phase.seconds <= 5) return String(phase.seconds);
    if (second === 0) {
      const sets = phase.remainingSets ? `${phase.remainingSets} ${phase.remainingSets === 1 ? "set" : "sets"} remaining. ` : "";
      return `${sets}Rest for ${phase.seconds} seconds.${phase.next ? ` Next, ${phase.next}.` : ""}`;
    }
    const left = (phase.seconds ?? 0) - second;
    return left >= 1 && left <= 5 ? String(left) : null;
  }
  if (phase.pacing) {
    const { inSec, outSec } = phase.pacing;
    const into = second % (inSec + outSec);
    if (into === 0) return "Breathe in";
    if (into === inSec) return "Breathe out";
    return String(into < inSec ? into + 1 : into - inSec + 1);
  }
  if (second === 0) return `Start ${phase.name}.`;
  const left = phase.seconds == null ? 0 : phase.seconds - second;
  return left >= 1 && left <= 5 ? String(left) : null;
}

export function CoachVoice({ phase, active, complete = false }: { phase: Phase | null; active: boolean; complete?: boolean }) {
  const [mode, setMode] = useState<"off" | "device" | "browser">("off");
  const [unavailable, setUnavailable] = useState(false);
  const last = useRef("");
  const phaseKey = phase?.key;
  const phaseName = phase?.name;
  const startedAt = phase?.startedAt;
  const seconds = phase?.seconds;
  const rest = phase?.rest;
  const next = phase?.next;
  const remainingSets = phase?.remainingSets;
  const inhale = phase?.pacing?.inSec;
  const exhale = phase?.pacing?.outSec;

  function speak(text: string, output: "device" | "browser") {
    if (output === "device") {
      void androidRequest("speakCoachVoice", text);
    } else {
      window.speechSynthesis.cancel();
      const phrase = new SpeechSynthesisUtterance(text);
      phrase.lang = "en";
      phrase.rate = 1.15;
      window.speechSynthesis.speak(phrase);
    }
  }

  useEffect(() => {
    if (mode === "off") return;
    const stop = () => {
      if (mode === "device") void androidRequest("stopCoachVoice");
      else window.speechSynthesis.cancel();
    };
    if (complete && last.current !== "finished") {
      last.current = "finished";
      speak("Session complete. Well done.", mode);
      return;
    }
    if (!active || phaseKey == null || startedAt == null || seconds === undefined || !phaseName) return stop;
    const current: Phase = {
      key: phaseKey, name: phaseName, seconds, startedAt, rest, next, remainingSets,
      pacing: inhale && exhale ? { inSec: inhale, outSec: exhale } : undefined,
    };
    const tick = () => {
      if (document.visibilityState !== "visible") return stop();
      const elapsed = (Date.now() - startedAt) / 1000;
      if (elapsed < 0) return;
      const second = Math.floor(elapsed);
      const key = `${phaseKey}:${second}`;
      if (last.current === key) return;
      last.current = key;
      const text = workoutCue(current, second);
      if (text && elapsed - second < 0.55) speak(text, mode);
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => { window.clearInterval(timer); stop(); };
  }, [active, complete, exhale, inhale, mode, next, phaseKey, phaseName, remainingSets, rest, seconds, startedAt]);

  async function toggle() {
    if (mode !== "off") return setMode("off");
    primeAudio();
    if (inPulseAndroid() && await androidRequest<boolean>("prepareCoachVoice", undefined, 2500)) {
      setUnavailable(false);
      speak("Voice guidance on.", "device");
      setMode("device");
    } else if (typeof window.speechSynthesis?.speak === "function") {
      setUnavailable(false);
      speak("Voice guidance on.", "browser");
      setMode("browser");
    } else setUnavailable(true);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" aria-pressed={mode !== "off"} icon={mode === "off" ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
        onClick={() => void toggle()}>Voice {mode === "off" ? "off" : "on"}</Button>
      {unavailable && <span role="status" className="text-xs text-muted-foreground">Speech is unavailable on this device.</span>}
    </div>
  );
}
