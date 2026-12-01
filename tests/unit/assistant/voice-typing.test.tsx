import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVoiceTyping } from "@/components/pulse/tempo/use-voice-typing";

class RecognitionDouble {
  static latest: RecognitionDouble;
  onresult: ((event: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();

  constructor() {
    RecognitionDouble.latest = this;
  }

  result(text: string) {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("Tempo voice typing", () => {
  it("appends finalized browser transcripts once and waits for the last result on stop", () => {
    vi.stubGlobal("webkitSpeechRecognition", RecognitionDouble);
    const append = vi.fn();
    const { result } = renderHook(() => useVoiceTyping(true, append));
    act(() => result.current.toggle());
    expect(result.current.state).toBe("listening");
    const browser = RecognitionDouble.latest;
    act(() => result.current.toggle());
    expect(browser.stop).toHaveBeenCalledOnce();
    expect(result.current.state).toBe("finishing");
    act(() => {
      browser.result("Log 250 ml water");
      browser.result("Log 250 ml water");
      browser.onend?.();
    });
    expect(append).toHaveBeenCalledExactlyOnceWith("Log 250 ml water");
    expect(result.current.state).toBe("ready");
  });

  it("releases the microphone and ignores late transcription when the panel closes", async () => {
    vi.stubGlobal("SpeechRecognition", RecognitionDouble);
    const append = vi.fn();
    const { result, rerender } = renderHook(({ open }) => useVoiceTyping(open, append), { initialProps: { open: true } });
    act(() => result.current.toggle());
    const browser = RecognitionDouble.latest;
    await act(async () => rerender({ open: false }));
    expect(browser.abort).toHaveBeenCalledOnce();
    act(() => browser.result("Late result"));
    expect(append).not.toHaveBeenCalled();
    expect(result.current.state).toBe("ready");
  });

  it("shows the browser microphone permission guidance and can retry", () => {
    vi.stubGlobal("SpeechRecognition", RecognitionDouble);
    const { result } = renderHook(() => useVoiceTyping(true, vi.fn()));
    act(() => result.current.toggle());
    act(() => RecognitionDouble.latest.onerror?.({ error: "not-allowed" }));
    expect(result.current.state).toBe("ready");
    expect(result.current.notice).toMatch(/allow microphone access/i);
    act(() => result.current.toggle());
    expect(result.current.state).toBe("listening");
    expect(result.current.notice).toBeNull();
  });

  it("offers keyboard dictation when the browser blocks its speech service", () => {
    vi.stubGlobal("SpeechRecognition", RecognitionDouble);
    const { result } = renderHook(() => useVoiceTyping(true, vi.fn()));
    act(() => result.current.toggle());
    act(() => RecognitionDouble.latest.onerror?.({ error: "service-not-allowed" }));
    expect(result.current.state).toBe("ready");
    expect(result.current.notice).toMatch(/browser’s dictation service is unavailable/);
    expect(result.current.notice).toMatch(/phone’s keyboard/);
  });
});
