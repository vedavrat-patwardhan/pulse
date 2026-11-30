import { beforeEach, describe, expect, it, vi } from "vitest";

const getUser = vi.fn();
vi.mock("@/lib/auth", () => ({ getUser: () => getUser() }));
vi.mock("@/lib/db", () => ({ db: { userSettings: { findUnique: async () => ({ timezone: "Asia/Kolkata" }) } } }));
vi.mock("@/modules/profile/application/ensure-profile", () => ({ ensureProfile: async () => undefined }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const applyOps = vi.fn(async () => []);
vi.mock("@/modules/sync", async () => {
  const { z } = await import("zod");
  return { applyOps: (...a: unknown[]) => (applyOps as (...x: unknown[]) => unknown)(...a), syncRequestSchema: z.object({ ops: z.array(z.unknown()) }) };
});

const URL_ = "http://localhost:3000/api/sync";
const req = (init: { body?: string; headers?: Record<string, string> } = {}) =>
  new Request(URL_, { method: "POST", body: init.body ?? JSON.stringify({ ops: [] }), headers: { "content-type": "application/json", origin: "http://localhost:3000", ...init.headers } });

describe("POST /api/sync guards", () => {
  beforeEach(() => {
    getUser.mockResolvedValue({ id: "u1", email: "a@b.test" });
    applyOps.mockClear();
  });

  it("accepts a same-origin JSON request", async () => {
    const { POST } = await import("@/app/api/sync/route");
    expect((await POST(req())).status).toBe(200);
  });

  it("rejects non-JSON content types with 415", async () => {
    const { POST } = await import("@/app/api/sync/route");
    expect((await POST(req({ headers: { "content-type": "text/plain" } }))).status).toBe(415);
    expect(applyOps).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests with 403, and a missing Origin unless Sec-Fetch-Site is same-origin", async () => {
    const { POST } = await import("@/app/api/sync/route");
    expect((await POST(req({ headers: { origin: "https://evil.example" } }))).status).toBe(403);
    const noOrigin = (h: Record<string, string>) =>
      new Request(URL_, { method: "POST", body: "{\"ops\":[]}", headers: { "content-type": "application/json", ...h } });
    expect((await POST(noOrigin({}))).status).toBe(403);
    expect((await POST(noOrigin({ "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await POST(noOrigin({ "sec-fetch-site": "same-origin" }))).status).toBe(200);
  });

  it("rejects bodies over 1 MB with 413", async () => {
    const { POST } = await import("@/app/api/sync/route");
    const big = JSON.stringify({ ops: [], pad: "x".repeat(1024 * 1024 + 1) });
    expect((await POST(req({ body: big }))).status).toBe(413);
    expect(applyOps).not.toHaveBeenCalled();
  });

  it("still returns 401 when signed out and 400 on bad JSON", async () => {
    const { POST } = await import("@/app/api/sync/route");
    expect((await POST(req({ body: "{nope" }))).status).toBe(400);
    getUser.mockResolvedValue(null);
    expect((await POST(req())).status).toBe(401);
  });
});
