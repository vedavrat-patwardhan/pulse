import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";

describe("safeNextPath", () => {
  it("keeps same-origin relative paths", () => {
    expect(safeNextPath("/plan")).toBe("/plan");
    expect(safeNextPath("/train/session?id=1#x")).toBe("/train/session?id=1#x");
  });

  it("falls back for missing or external targets", () => {
    expect(safeNextPath(null)).toBe("/today");
    expect(safeNextPath("")).toBe("/today");
    expect(safeNextPath("https://evil.com")).toBe("/today");
    expect(safeNextPath("//evil.com")).toBe("/today");
    expect(safeNextPath("/\\evil.com")).toBe("/today");
    expect(safeNextPath("javascript:alert(1)")).toBe("/today");
    expect(safeNextPath("/ok\n//evil.com")).toBe("/today");
  });

  it("honours a custom fallback", () => {
    expect(safeNextPath("http://x", "/me")).toBe("/me");
  });
});
