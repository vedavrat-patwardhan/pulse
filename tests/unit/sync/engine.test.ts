import { describe, expect, it, vi } from "vitest";
import { SyncEngine, type EngineDeps } from "@/offline/engine";
import { MemoryStore } from "@/offline/storage";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function setup(handler: (url: string, init?: RequestInit) => Response | Promise<Response>, over: Partial<EngineDeps> = {}) {
  let n = 0;
  let now = 1_000_000;
  const store = new MemoryStore();
  const calls: { url: string; init?: RequestInit }[] = [];
  const engine = new SyncEngine({
    openStore: async () => store,
    fetch: (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return handler(url, init);
    }) as unknown as typeof fetch,
    now: () => now,
    isOnline: () => true,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`,
    random: () => 0.5,
    withLock: (fn) => fn(),
    ...over,
  });
  return { engine, store, calls, advance: (ms: number) => (now += ms) };
}

const okHandler = (userId = "u1") => (url: string, init?: RequestInit) => {
  if (init?.method === "GET") return json({ userId });
  const { ops } = JSON.parse(String(init?.body)) as { ops: { opId: string }[] };
  return json({ userId, results: ops.map((o) => ({ opId: o.opId, status: "applied", entityId: o.opId })) });
};

describe("sync engine", () => {
  it("queues, sends in order and clears applied ops", async () => {
    const { engine, calls, store } = setup(okHandler());
    await engine.init();
    const a = await engine.enqueue("water.log", { id: "a", amountMl: 250 });
    const b = await engine.enqueue("water.undo", { id: "a" });
    expect(engine.getSnapshot().status).toMatchObject({ kind: "pending", pending: 2 });
    await engine.flush();
    const post = calls.find((c) => c.init?.method === "POST")!;
    expect((JSON.parse(String(post.init!.body)).ops as { opId: string }[]).map((o) => o.opId)).toEqual([a.opId, b.opId]);
    expect(engine.getSnapshot().status.kind).toBe("synced");
    expect(engine.getSnapshot().status.lastSyncAt).not.toBeNull();
    expect(await store.listOps()).toEqual([]);
    engine.dispose();
  });

  it("keeps ops and backs off after a network failure", async () => {
    let fail = true;
    const { engine, advance } = setup((url, init) => {
      if (init?.method === "GET") return json({ userId: "u1" });
      if (fail) throw new TypeError("Failed to fetch");
      return okHandler()(url, init);
    });
    await engine.init();
    await engine.enqueue("water.log", { id: "a", amountMl: 250 });
    await engine.flush();
    const [op] = engine.getSnapshot().ops;
    expect(op).toMatchObject({ status: "pending", attempts: 1 });
    expect(op!.nextAttemptAt).toBeGreaterThan(1_000_000);
    await engine.flush(); // still backing off: nothing sent
    expect(engine.getSnapshot().ops[0]!.attempts).toBe(1);
    fail = false;
    advance(10_000);
    await engine.flush();
    expect(engine.getSnapshot().ops).toHaveLength(0);
    engine.dispose();
  });

  it("keeps rejected ops visible and retryable, never dropping them", async () => {
    const { engine } = setup((url, init) => {
      if (init?.method === "GET") return json({ userId: "u1" });
      const { ops } = JSON.parse(String(init?.body)) as { ops: { opId: string }[] };
      return json({ userId: "u1", results: ops.map((o) => ({ opId: o.opId, status: "rejected", error: "Water log not found." })) });
    });
    await engine.init();
    await engine.enqueue("water.undo", { id: "zzz" });
    await engine.flush();
    const snap = engine.getSnapshot();
    expect(snap.status).toMatchObject({ kind: "failed", failed: 1 });
    expect(snap.ops[0]).toMatchObject({ status: "rejected", lastError: "Water log not found." });
    await engine.retry([snap.ops[0]!.opId]);
    expect(engine.getSnapshot().ops[0]).toMatchObject({ status: "pending", attempts: 0 });
    engine.dispose();
  });

  it("discard removes the op but keeps a JSON copy", async () => {
    const { engine } = setup(okHandler(), { isOnline: () => false });
    await engine.init();
    const op = await engine.enqueue("water.log", { id: "a", amountMl: 250 });
    await engine.discard(op.opId);
    expect(engine.getSnapshot().ops).toHaveLength(0);
    const kept = await engine.getDiscarded();
    expect(kept).toHaveLength(1);
    expect(kept[0]!.op.opId).toBe(op.opId);
    engine.dispose();
  });

  it("does not send while offline", async () => {
    const { engine, calls } = setup(okHandler(), { isOnline: () => false });
    await engine.init();
    await engine.enqueue("water.log", { id: "a", amountMl: 250 });
    await engine.flush();
    expect(calls).toHaveLength(0);
    expect(engine.getSnapshot().status).toMatchObject({ kind: "offline", pending: 1 });
    engine.dispose();
  });

  it("never sends ops queued by a different user, and keeps them with a warning", async () => {
    const { engine, store, calls } = setup(okHandler("u2"));
    await store.setMeta("userId", "u1");
    await engine.init();
    await engine.enqueue("water.log", { id: "a", amountMl: 250 }); // tagged u1
    await engine.flush(); // the session is now u2
    expect(calls.some((c) => c.init?.method === "POST")).toBe(false);
    const snap = engine.getSnapshot();
    expect(snap.userId).toBe("u2");
    expect(snap.ops).toHaveLength(1);
    expect(snap.status).toMatchObject({ kind: "synced", pending: 0, foreign: 1 });
    engine.dispose();
  });

  it("stamps ops with the server session user and quarantines the previous account's ops", async () => {
    const { engine, store, calls } = setup(okHandler("u2"));
    await store.setMeta("userId", "u1");
    await store.setMeta("lastSyncAt", 123);
    await store.putOps([
      { opId: "old-1", name: "water.log", entity: "water_log", kind: "create", payload: { id: "x" }, createdAt: 1, userId: "u1", attempts: 0, status: "pending", lastError: null, nextAttemptAt: 0 },
      { opId: "old-null", name: "water.log", entity: "water_log", kind: "create", payload: { id: "y" }, createdAt: 2, userId: null, attempts: 0, status: "pending", lastError: null, nextAttemptAt: 0 },
    ]);
    await engine.setSessionUser("u2");
    const mine = await engine.enqueue("water.log", { id: "new", amountMl: 250 });
    expect(mine.userId).toBe("u2");
    expect(await store.getMeta("userId")).toBe("u2");
    expect(await store.getMeta("lastSyncAt")).toBeNull();
    expect(engine.getSnapshot().ops.find((o) => o.opId === "old-null")?.userId).toBe("u1");
    await engine.flush();
    const post = calls.find((c) => c.init?.method === "POST")!;
    expect((JSON.parse(String(post.init!.body)).ops as { opId: string }[]).map((o) => o.opId)).toEqual([mine.opId]);
    expect(engine.getSnapshot().status).toMatchObject({ foreign: 2, pending: 0 });
    engine.dispose();
  });

  it("adopts unowned ops on a first sign-in without quarantine", async () => {
    const { engine, store } = setup(okHandler("u1"), { isOnline: () => false });
    await store.putOps([{ opId: "o", name: "water.log", entity: "water_log", kind: "create", payload: {}, createdAt: 1, userId: null, attempts: 0, status: "pending", lastError: null, nextAttemptAt: 0 }]);
    await engine.setSessionUser("u1");
    expect(engine.getSnapshot().ops[0]!.userId).toBe("u1");
    expect(engine.getSnapshot().status.foreign).toBe(0);
    engine.dispose();
  });

  it("flags a signed-out session without losing anything", async () => {
    const { engine } = setup(() => json({ error: "unauthorized" }, 401));
    await engine.init();
    await engine.enqueue("water.log", { id: "a", amountMl: 250 });
    await engine.flush();
    expect(engine.getSnapshot().status).toMatchObject({ kind: "failed", authRequired: true });
    expect(engine.getSnapshot().ops).toHaveLength(1);
    engine.dispose();
  });

  it("generates the device id once and reuses it", async () => {
    const { engine, store } = setup(okHandler());
    await engine.init();
    const id = engine.getSnapshot().deviceId;
    expect(id).toBeTruthy();
    const again = new SyncEngine({ openStore: async () => store, fetch: vi.fn() as unknown as typeof fetch, now: () => 0, isOnline: () => true, uuid: () => "other", withLock: (fn) => fn() });
    await again.init();
    expect(again.getSnapshot().deviceId).toBe(id);
  });
});
