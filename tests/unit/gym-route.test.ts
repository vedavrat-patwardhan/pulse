// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const { auth, read, write } = vi.hoisted(() => ({ auth: vi.fn(), read: vi.fn(), write: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getUser: auth,
  ensureProfileOnce: async () => ({ onboardedAt: new Date(), tz: "Asia/Kolkata" }),
}));
vi.mock("@/modules/gym/live", () => ({phoneHandoff: vi.fn(), readHandoff: vi.fn(), phoneStatus: vi.fn()}));
vi.mock("@/modules/gym/store", () => ({ readGym: read, saveGym: write }));
import { GET, PUT } from "@/app/api/gym/[...path]/route";
const params = { params: Promise.resolve({ path: ["data"] }) };
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id: "current" });
});
it("refuses signed-out, stale and unscoped reads", async () => {
  const req = new Request("https://pulse.test/api/gym/data");
  auth.mockResolvedValueOnce(null);
  expect((await GET(req, params)).status).toBe(401);
  expect((await GET(req, params)).status).toBe(403);
  expect((await GET(new Request(req, { headers: { "x-gym-owner": "old" } }), params)).status).toBe(403);
  expect(read).not.toHaveBeenCalled();
});
it("rejects foreign origins, oversize documents and malformed JSON before saving", async () => {
  const req = (body: string, site = "same-origin") =>
    new Request("https://pulse.test/api/gym/data", {
      method: "PUT",
      body,
      headers: {
        "content-type": "application/json",
        "x-gym-owner": "current",
        "sec-fetch-site": site,
      },
    });
  expect((await PUT(req("{}", "cross-site"), params)).status).toBe(403);
  expect((await PUT(req("!".repeat(4000001)), params)).status).toBe(413);
  expect((await PUT(req("{"), params)).status).toBe(400);
  expect((await PUT(req('{"__proto__":{}}'), params)).status).toBe(400);
  expect(write).not.toHaveBeenCalled();
});
it("passes conflicts through without caching or taking the identity from the payload", async () => {
  write.mockResolvedValue({ status: 409, body: { rev: 10, state: {} } });
  const result = await PUT(
    new Request("https://pulse.test/api/gym/data", {
      method: "PUT",
      body: '{"userId":"old"}',
      headers: {
        "content-type": "application/json",
        "x-gym-owner": "current",
      },
    }),
    params,
  );
  expect(result.status).toBe(409);
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect(write).toHaveBeenCalledWith({ userId: "current", tz: "Asia/Kolkata" }, { userId: "old" });
});
