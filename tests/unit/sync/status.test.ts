import { describe, expect, it } from "vitest";
import { computeStatus, statusLabel } from "@/offline/status";
import type { QueuedOp } from "@/offline/types";

const op = (status: QueuedOp["status"], userId: string | null = "u1"): QueuedOp => ({
  opId: crypto.randomUUID(),
  name: "water.log",
  entity: "water_log",
  kind: "create",
  payload: {},
  createdAt: 0,
  userId,
  attempts: 0,
  status,
  lastError: null,
  nextAttemptAt: 0,
});
const base = { online: true, userId: "u1", lastSyncAt: null, syncing: false, persistent: true, authRequired: false };

describe("status reducer", () => {
  it("synced when the queue is empty", () => {
    expect(computeStatus({ ...base, ops: [] }).kind).toBe("synced");
  });
  it("pending counts pending and inflight", () => {
    const s = computeStatus({ ...base, ops: [op("pending"), op("inflight")] });
    expect(s).toMatchObject({ kind: "pending", pending: 2 });
  });
  it("offline wins over pending, keeping the count", () => {
    expect(computeStatus({ ...base, online: false, ops: [op("pending"), op("pending"), op("pending")] })).toMatchObject({ kind: "offline", pending: 3 });
  });
  it("failed when an op was rejected or gave up, or the session ended", () => {
    expect(computeStatus({ ...base, ops: [op("rejected"), op("pending")] })).toMatchObject({ kind: "failed", failed: 1, pending: 1 });
    expect(computeStatus({ ...base, ops: [op("failed")] }).kind).toBe("failed");
    expect(computeStatus({ ...base, ops: [], authRequired: true }).kind).toBe("failed");
  });
  it("another account's ops are not counted as pending", () => {
    expect(computeStatus({ ...base, ops: [op("pending", "u2")] })).toMatchObject({ kind: "synced", pending: 0, foreign: 1 });
  });
  it("labels", () => {
    const at = new Date(2026, 10, 30, 7, 42).getTime();
    expect(statusLabel(computeStatus({ ...base, ops: [], lastSyncAt: at }))).toBe("Synced 07:42");
    expect(statusLabel(computeStatus({ ...base, ops: [op("pending"), op("pending"), op("pending")] }))).toBe("Pending · 3");
    expect(statusLabel(computeStatus({ ...base, online: false, ops: [op("pending"), op("pending"), op("pending")] }))).toBe("Offline · 3 pending");
    expect(statusLabel(computeStatus({ ...base, online: false, ops: [] }))).toBe("Offline");
    expect(statusLabel(computeStatus({ ...base, ops: [op("rejected")] }))).toBe("Sync failed · Retry");
  });
});
