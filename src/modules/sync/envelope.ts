import { z } from "zod";

/**
 * Pure (no server imports): shared by the server registry and the browser queue.
 * Every offline-capable mutation has a stable `name`; the server registry maps it to a use case.
 */
export const OP_DEFS = {
  "water.log": { entity: "water_log", kind: "create" },
  "water.undo": { entity: "water_log", kind: "delete" },
  "food.log": { entity: "meal_entry", kind: "create" },
  "food.updateQuantity": { entity: "meal_entry", kind: "update" },
  "food.delete": { entity: "meal_entry", kind: "delete" },
  "activity.start": { entity: "planned_activity", kind: "action" },
  "activity.pause": { entity: "planned_activity", kind: "action" },
  "activity.resume": { entity: "planned_activity", kind: "action" },
  "activity.complete": { entity: "planned_activity", kind: "action" },
  "activity.completeNow": { entity: "planned_activity", kind: "action" },
  "activity.completeAsPlanned": { entity: "planned_activity", kind: "action" },
  "activity.skip": { entity: "planned_activity", kind: "action" },
  "activity.reopen": { entity: "planned_activity", kind: "action" },
  "set.log": { entity: "exercise_set", kind: "create" },
  "set.delete": { entity: "exercise_set", kind: "delete" },
  "session.start": { entity: "training_session", kind: "create" },
  "checkIn.save": { entity: "daily_check_in", kind: "update" },
  "pain.log": { entity: "pain_log", kind: "create" },
  "metric.add": { entity: "health_metric", kind: "create" },
  "measurement.add": { entity: "body_measurement", kind: "create" },
  "sleep.upsert": { entity: "sleep_log", kind: "update" },
  "steps.upsert": { entity: "step_log", kind: "update" },
} as const satisfies Record<string, { entity: string; kind: "create" | "update" | "delete" | "action" }>;

export type OpName = keyof typeof OP_DEFS;
export const OP_NAMES = Object.keys(OP_DEFS) as OpName[];
export const isOpName = (name: string): name is OpName => Object.hasOwn(OP_DEFS, name);

export const MAX_OPS_PER_REQUEST = 200;

export const opEnvelopeSchema = z.object({
  opId: z.uuid(),
  deviceId: z.string().min(1).max(100),
  entity: z.string().min(1).max(60),
  kind: z.enum(["create", "update", "delete", "action"]),
  name: z.string().min(1).max(60),
  payload: z.record(z.string(), z.unknown()),
  baseVersion: z.number().int().min(1).optional(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type OpEnvelope = z.infer<typeof opEnvelopeSchema>;

export const syncRequestSchema = z.object({
  ops: z.array(opEnvelopeSchema).min(1).max(MAX_OPS_PER_REQUEST),
});
export type SyncRequest = z.infer<typeof syncRequestSchema>;

/**
 * applied: done (or already done). conflict: stale baseVersion, stored for review (never retried).
 * rejected: invalid / not found (never retried). retry: unexpected server error, not recorded.
 */
export type OpResult =
  | { opId: string; status: "applied"; entityId: string; version?: number }
  | { opId: string; status: "conflict"; conflictId: string }
  | { opId: string; status: "rejected"; error: string }
  | { opId: string; status: "retry" };

export type SyncResponse = { userId: string; results: OpResult[] };
