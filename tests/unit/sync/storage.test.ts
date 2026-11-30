import { describe, expect, it } from "vitest";
import { MemoryStore, ResilientStore, type OfflineStore } from "@/offline/storage";
import type { QueuedOp } from "@/offline/types";

const op = (id: string): QueuedOp => ({
  opId: id,
  name: "water.log",
  entity: "water_log",
  kind: "create",
  payload: { amountMl: 250 },
  createdAt: 1,
  userId: null,
  attempts: 0,
  status: "pending",
  lastError: null,
  nextAttemptAt: 0,
});

const broken: OfflineStore = {
  persistent: true,
  listOps: () => Promise.reject(new Error("IndexedDB unavailable")),
  putOps: () => Promise.reject(new Error("IndexedDB unavailable")),
  deleteOps: () => Promise.reject(new Error("IndexedDB unavailable")),
  getMeta: () => Promise.reject(new Error("IndexedDB unavailable")),
  setMeta: () => Promise.reject(new Error("IndexedDB unavailable")),
};

describe("offline store", () => {
  it("memory store keeps ops and meta, and hands out copies", async () => {
    const s = new MemoryStore();
    await s.putOps([op("a"), op("b")]);
    await s.deleteOps(["a"]);
    const list = await s.listOps();
    expect(list.map((o) => o.opId)).toEqual(["b"]);
    list[0]!.attempts = 9;
    expect((await s.listOps())[0]!.attempts).toBe(0);
    await s.setMeta("deviceId", "d");
    expect(await s.getMeta("deviceId")).toBe("d");
    expect(s.persistent).toBe(false);
  });

  it("falls back to memory when IndexedDB is unavailable, and says so", async () => {
    const s = new ResilientStore(null);
    expect(s.persistent).toBe(false);
    await s.putOps([op("a")]);
    expect((await s.listOps()).map((o) => o.opId)).toEqual(["a"]);
  });

  it("switches to memory the first time the persistent store throws", async () => {
    const s = new ResilientStore(broken);
    expect(s.persistent).toBe(true);
    await s.putOps([op("a")]);
    expect(s.persistent).toBe(false);
    expect((await s.listOps()).map((o) => o.opId)).toEqual(["a"]);
  });
});
