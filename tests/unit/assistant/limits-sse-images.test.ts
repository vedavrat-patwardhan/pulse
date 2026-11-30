import { describe, expect, it } from "vitest";
import { evaluateDaily, limitMessage } from "@/modules/assistant/domain/limits";
import { encodeEvent, parseSse, type ChatEvent } from "@/modules/assistant/domain/sse";
import { decodedSize, ImageError, sniffMediaType, validateImages } from "@/modules/assistant/domain/images";
import { MAX_IMAGE_BYTES } from "@/modules/assistant/domain/constants";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe("daily limits", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  const end = new Date("2026-11-30T18:30:00Z");
  it("allows up to the limit and blocks after", () => {
    expect(evaluateDaily(60, 60, now, end).allowed).toBe(true);
    const over = evaluateDaily(61, 60, now, end);
    expect(over.allowed).toBe(false);
    expect(over.remaining).toBe(0);
    expect(over.retryAfterSec).toBe(8.5 * 3600);
  });
  it("words the limit calmly", () => {
    expect(limitMessage("messages", 8 * 3600)).toBe("You've used today's 60 messages with Tempo. It starts fresh in about 8 hours.");
    expect(limitMessage("images", 30)).toContain("20 photos");
    expect(limitMessage("images", 30)).toContain("in a minute");
    expect(limitMessage("messages", 20 * 60)).toContain("in 20 minutes");
  });
});

describe("event stream encoding", () => {
  const events: ChatEvent[] = [
    { type: "text", delta: "Hi\nthere" },
    { type: "tool_start", id: "t1", name: "get_today", label: "Checking today" },
    { type: "tool_end", id: "t1", name: "get_today", ok: true, summary: "Checked", actionId: "a1" },
    { type: "done", conversationId: "c", messageId: "m" },
    { type: "error", message: "x" },
  ];
  it("frames each event as one data line", () => {
    expect(encodeEvent(events[0]!)).toBe('data: {"type":"text","delta":"Hi\\nthere"}\n\n');
  });
  it("parses events, including ones split across chunks", () => {
    const wire = events.map(encodeEvent).join("");
    const cut = 40;
    const a = parseSse(wire.slice(0, cut));
    const b = parseSse(a.rest + wire.slice(cut));
    expect([...a.events, ...b.events]).toEqual(events);
    expect(b.rest).toBe("");
  });
  it("skips malformed or unknown frames", () => {
    expect(parseSse('data: {nope\n\ndata: {"type":"weird"}\n\n').events).toEqual([]);
  });
});

describe("image validation", () => {
  it("accepts a real JPEG and PNG", () => {
    const out = validateImages([
      { mediaType: "image/jpeg", dataBase64: JPEG.toString("base64") },
      { mediaType: "image/png", dataBase64: PNG.toString("base64") },
    ]);
    expect(out.map((i) => i.mediaType)).toEqual(["image/jpeg", "image/png"]);
  });
  it("rejects wrong types, mismatched signatures, bad base64 and too many", () => {
    expect(() => validateImages([{ mediaType: "image/gif", dataBase64: JPEG.toString("base64") }])).toThrow(ImageError);
    expect(() => validateImages([{ mediaType: "image/png", dataBase64: JPEG.toString("base64") }])).toThrow(ImageError);
    expect(() => validateImages([{ mediaType: "image/jpeg", dataBase64: "not base64!" }])).toThrow(ImageError);
    const ok = { mediaType: "image/jpeg", dataBase64: JPEG.toString("base64") };
    expect(() => validateImages([ok, ok, ok, ok])).toThrow(/up to 3/);
  });
  it("rejects photos over 5 MB by size, before decoding", () => {
    const big = "A".repeat(Math.ceil(((MAX_IMAGE_BYTES + 10) * 4) / 3 / 4) * 4);
    expect(decodedSize(big)).toBeGreaterThan(MAX_IMAGE_BYTES);
    expect(() => validateImages([{ mediaType: "image/jpeg", dataBase64: big }])).toThrow(/too large/);
  });
  it("sniffs webp and unknown data", () => {
    const webp = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
    expect(sniffMediaType(webp)).toBe("image/webp");
    expect(sniffMediaType(Buffer.from("hello"))).toBeNull();
  });
});
