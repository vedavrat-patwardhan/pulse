"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { androidRequest, inPulseAndroid } from "../android-bridge";

type SpeechResult = { isFinal: boolean; [index: number]: { transcript: string } };
type SpeechResults = { length: number; [index: number]: SpeechResult };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: SpeechResults }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function explainError(error: string): string {
  if (error === "not-allowed") return "Allow microphone access for Pulse in your browser, then try again.";
  if (error === "service-not-allowed") return "Your browser’s dictation service is unavailable. Try the microphone on your phone’s keyboard.";
  if (error === "audio-capture") return "Your browser couldn’t access a microphone.";
  if (error === "network") return "The browser’s dictation service isn’t reachable. Try again when connected.";
  if (error === "no-speech") return "No speech detected. Tap the microphone to try again.";
  return "Voice typing stopped. You can keep typing or try again.";
}

export function useVoiceTyping(enabled: boolean, append: (text: string) => void) {
  const [state, setState] = useState<"ready" | "listening" | "finishing">("ready");
  const [notice, setNotice] = useState<string | null>(null);
  const current = useRef<Recognition | null>(null);
  const voiceTurn = useRef(0);

  const abort = useCallback(() => {
    voiceTurn.current++;
    const recognition = current.current;
    if (!recognition) return;
    current.current = null;
    recognition.onresult = recognition.onerror = recognition.onend = null;
    recognition.abort();
  }, []);

  const cancel = useCallback(() => {
    abort();
    setState("ready");
    setNotice(null);
  }, [abort]);

  useEffect(() => {
    if (!enabled) {
      abort();
      queueMicrotask(cancel);
    }
    return abort;
  }, [enabled, abort, cancel]);

  function toggle() {
    if (!enabled || state === "finishing") return;
    if (current.current) {
      setState("finishing");
      try {
        current.current.stop();
      } catch {
        cancel();
      }
      return;
    }
    if (inPulseAndroid()) {
      const turn = ++voiceTurn.current;
      setState("finishing");
      setNotice(null);
      void androidRequest<string | false | null>("voiceTyping", navigator.language || "en", 120_000).then((result) => {
        if (turn !== voiceTurn.current) return;
        setState("ready");
        if (typeof result === "string" && result.trim()) append(result.trim());
        else if (result === false || result === undefined) setNotice("Voice typing is unavailable. Try the microphone on your phone’s keyboard.");
      });
      return;
    }
    const browser = window as SpeechWindow;
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setNotice("Voice typing is unavailable in this browser. Try the microphone on your phone’s keyboard.");
      return;
    }

    setNotice(null);
    try {
      const recognition = new SpeechRecognition();
      current.current = recognition;
      recognition.lang = navigator.language || document.documentElement.lang || "en";
      recognition.continuous = true;
      recognition.interimResults = false;
      const received = new Set<number>();
      recognition.onresult = ({ results, resultIndex }) => {
        if (current.current !== recognition) return;
        const parts: string[] = [];
        for (let i = resultIndex; i < results.length; i++) {
          const result = results[i];
          if (!result.isFinal || received.has(i)) continue;
          received.add(i);
          const text = result[0]?.transcript.trim();
          if (text) parts.push(text);
        }
        if (parts.length) append(parts.join(" "));
      };
      recognition.onend = () => {
        if (current.current !== recognition) return;
        current.current = null;
        setState("ready");
        if (!received.size) setNotice(explainError("no-speech"));
      };
      recognition.onerror = ({ error }) => {
        if (current.current !== recognition) return;
        current.current = null;
        recognition.onresult = recognition.onerror = recognition.onend = null;
        setState("ready");
        if (error !== "aborted") setNotice(explainError(error));
      };
      setState("listening");
      recognition.start();
    } catch {
      current.current = null;
      setState("ready");
      setNotice("Couldn’t start voice typing. Check microphone access and try again.");
    }
  }

  return { state, notice, toggle, cancel };
}
