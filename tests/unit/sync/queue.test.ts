import { describe, expect, it } from "vitest";
import { MAX_ATTEMPTS, applyResults, backoffMs, failAttempt, isForeign, resetForRetry, selectBatch, sortOps } from "@/offline/queue";
import type { QueuedOp } from "@/offline/types";

const op = (n: number, over: Partial<QueuedOp> = {}): QueuedOp => ({
  opId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  name: "water.log",
  entity: "water_log",
  kind: "create",
  payload: { id: String(n), amountMl: 250 },
  createdAt: n * 1000,
  userId: "u1",
  attempts: 0,
  status: "pending",
  lastError: null,
  nextAttemptAt: 0,
  ...over,
});

describe("queue ordering", () => {
  it("sorts by createdAt, then opId", () => {
    const a = op(2);
    const b = op(1);
    const c = op(1, { opId: "00000000-0000-4000-8000-0000000000ff" });
    expect(sortOps([a, c, b]).map((o) => o.opId)).toEqual([b.opId, c.opId, a.opId]);
  });

  it("batches pending ops in order and caps the size", () => {
    const ops = Array.from({ length: 60 }, (_, i) => op(60 - i));
    const batch = selectBatch(ops, { now: 1e9, userId: "u1" });
    expect(batch).toHaveLength(50);
    expect(batch[0]!.createdAt).toBe(1000);
    expect(batch[49]!.createdAt).toBe(50_000);
  });

  it("stops at the first op still backing off, so later ops never overtake it", () => {
    const ops = [op(1), op(2, { nextAttemptAt: 10_000 }), op(3)];
    expect(selectBatch(ops, { now: 5_000, userId: "u1" }).map((o) => o.createdAt)).toEqual([1000]);
    expect(selectBatch(ops, { now: 10_000, userId: "u1" })).toHaveLength(3);
  });

  it("skips rejected/failed/inflight ops without blocking the rest", () => {
    const ops = [op(1, { status: "rejected" }), op(2, { status: "inflight" }), op(3)];
    expect(selectBatch(ops, { now: 0, userId: "u1" }).map((o) => o.createdAt)).toEqual([3000]);
  });

  it("never selects another account's ops", () => {
    const mine = op(1);
    const theirs = op(2, { userId: "u2" });
    const unowned = op(3, { userId: null });
    expect(isForeign(theirs, "u1")).toBe(true);
    expect(isForeign(unowned, "u1")).toBe(false);
    expect(selectBatch([mine, theirs, unowned], { now: 0, userId: "u1" }).map((o) => o.opId)).toEqual([mine.opId, unowned.opId]);
  });
});

describe("backoff", () => {
  it("grows exponentially and caps at 5 minutes", () => {
    const mid = () => 0.5; // jitter factor 1.0
    expect(backoffMs(1, mid)).toBe(2_000);
    expect(backoffMs(2, mid)).toBe(4_000);
    expect(backoffMs(3, mid)).toBe(8_000);
    expect(backoffMs(20, mid)).toBe(300_000);
    expect(backoffMs(20, () => 1)).toBe(300_000);
  });

  it("jitters between 75% and 125%", () => {
    expect(backoffMs(3, () => 0)).toBe(6_000);
    expect(backoffMs(3, () => 1)).toBe(10_000);
  });
});

describe("applying results", () => {
  const sent = [op(1), op(2), op(3), op(4)];
  const results = [
    { opId: sent[0]!.opId, status: "applied" as const, entityId: "e" },
    { opId: sent[1]!.opId, status: "conflict" as const, conflictId: "c" },
    { opId: sent[2]!.opId, status: "rejected" as const, error: "Water log not found." },
    { opId: sent[3]!.opId, status: "retry" as const },
  ];

  it("drops applied and conflicted ops (safe on the server) and keeps rejected and retried ones visible", () => {
    const out = applyResults(sent, results, { now: 1000, random: () => 0.5 });
    expect(out.removals).toEqual([sent[0]!.opId, sent[1]!.opId]);
    expect(out.applied).toBe(1);
    expect(out.conflicts).toBe(1);
    const rejected = out.updates.find((o) => o.opId === sent[2]!.opId)!;
    expect(rejected).toMatchObject({ status: "rejected", lastError: "Water log not found." });
    const retried = out.updates.find((o) => o.opId === sent[3]!.opId)!;
    expect(retried).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: 1000 + 2000 });
  });

  it("treats a missing result like a retry", () => {
    const out = applyResults([op(1)], [], { now: 0, random: () => 0.5 });
    expect(out.updates[0]).toMatchObject({ status: "pending", attempts: 1 });
  });

  it("gives up after MAX_ATTEMPTS but keeps the op, and a manual retry resets it", () => {
    let o = op(1);
    for (let i = 0; i < MAX_ATTEMPTS; i++) o = failAttempt(o, "boom", { now: 0, random: () => 0.5 });
    expect(o.status).toBe("failed");
    expect(resetForRetry(o)).toMatchObject({ status: "pending", attempts: 0, lastError: null, nextAttemptAt: 0 });
  });
});
