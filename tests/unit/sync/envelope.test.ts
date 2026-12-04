import { describe, expect, it, vi } from "vitest";
import { MAX_OPS_PER_REQUEST, OP_DEFS, OP_NAMES, opEnvelopeSchema, syncRequestSchema } from "@/modules/sync/envelope";

vi.mock("server-only", () => ({}));

const valid = {
  opId: "01900000-0000-7000-8000-000000000001",
  deviceId: "dev-1",
  entity: "water_log",
  kind: "create",
  name: "water.log",
  payload: { id: "01900000-0000-7000-8000-000000000002", amountMl: 250 },
  createdAt: "2026-11-30T07:42:00.000Z",
};

describe("op envelope", () => {
  it("accepts a well-formed op", () => {
    expect(opEnvelopeSchema.safeParse(valid).success).toBe(true);
    expect(opEnvelopeSchema.safeParse({ ...valid, baseVersion: 3 }).success).toBe(true);
  });
  it("rejects bad ids, kinds, versions and timestamps", () => {
    expect(opEnvelopeSchema.safeParse({ ...valid, opId: "nope" }).success).toBe(false);
    expect(opEnvelopeSchema.safeParse({ ...valid, kind: "upsert" }).success).toBe(false);
    expect(opEnvelopeSchema.safeParse({ ...valid, baseVersion: 0 }).success).toBe(false);
    expect(opEnvelopeSchema.safeParse({ ...valid, createdAt: "yesterday" }).success).toBe(false);
    expect(opEnvelopeSchema.safeParse({ ...valid, payload: "x" }).success).toBe(false);
  });
  it("bounds a request to 1..200 ops", () => {
    expect(syncRequestSchema.safeParse({ ops: [] }).success).toBe(false);
    expect(syncRequestSchema.safeParse({ ops: Array(MAX_OPS_PER_REQUEST).fill(valid) }).success).toBe(true);
    expect(syncRequestSchema.safeParse({ ops: Array(MAX_OPS_PER_REQUEST + 1).fill(valid) }).success).toBe(false);
  });
});

describe("registry coverage", () => {
  it("every op name has a schema and an apply, and agrees with the shared definitions", async () => {
    const { REGISTRY, getOpDef } = await import("@/modules/sync/application/registry");
    expect(Object.keys(REGISTRY).sort()).toEqual([...OP_NAMES].sort());
    for (const name of OP_NAMES) {
      const def = REGISTRY[name];
      expect(typeof def.schema.safeParse, name).toBe("function");
      expect(typeof def.apply, name).toBe("function");
      expect(def.entity, name).toBe(OP_DEFS[name].entity);
      expect(def.kind, name).toBe(OP_DEFS[name].kind);
    }
    expect(getOpDef("nope.nothing")).toBeUndefined();
    expect(getOpDef("constructor")).toBeUndefined();
  });

  it("supports the required operations", () => {
    expect([...OP_NAMES].sort()).toEqual(
      [
        "water.log", "water.undo", "food.log", "food.updateQuantity", "food.delete",
        "activity.start", "activity.pause", "activity.resume", "activity.complete", "activity.completeNow", "activity.completeAsPlanned",
        "activity.skip", "activity.reopen",
        "set.log", "set.delete", "session.start", "checkIn.save", "pain.log", "metric.add", "measurement.add", "sleep.upsert", "steps.upsert",
      ].sort(),
    );
  });

  it("payload schemas reject malformed payloads", async () => {
    const { REGISTRY } = await import("@/modules/sync/application/registry");
    expect(REGISTRY["water.log"].schema.safeParse({ id: "x", amountMl: 250 }).success).toBe(false);
    expect(REGISTRY["water.log"].schema.safeParse({ id: valid.opId, amountMl: 0 }).success).toBe(false);
    expect(REGISTRY["water.log"].schema.safeParse({ id: valid.opId, amountMl: 250 }).success).toBe(true);
    expect(REGISTRY["activity.start"].schema.safeParse({ id: valid.opId }).success).toBe(false);
  });
});
