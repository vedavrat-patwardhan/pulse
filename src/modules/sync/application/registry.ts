import type { z } from "zod";
import type { Ctx } from "@/lib/context";
import {
  activityRefSchema,
  completeActivity,
  completeAsPlanned,
  completeNow,
  completeNowSchema,
  pauseActivity,
  reopenActivity,
  resumeActivity,
  skipActivity,
  skipActivitySchema,
  startActivity,
  transitionRefSchema,
} from "@/modules/day";
import { addMeasurement, addMeasurementSchema, addMetric, addMetricSchema } from "@/modules/metrics";
import {
  deleteEntry,
  deleteEntrySchema,
  logFood,
  logFoodSchema,
  logWater,
  logWaterSchema,
  undoWater,
  undoWaterSchema,
  updateEntryQuantity,
  updateEntryQuantitySchema,
} from "@/modules/nutrition";
import { logPain, logPainSchema, saveCheckIn, saveCheckInSchema } from "@/modules/recovery";
import { upsertSleepLog, upsertSleepLogSchema } from "@/modules/sleep";
import { upsertSteps, upsertStepsSchema } from "@/modules/steps";
import {
  deleteSet,
  deleteSetSchema,
  logSet,
  logSetSchema,
  startSession,
  startSessionSchema,
} from "@/modules/training";
import { OP_DEFS, type OpName } from "../envelope";

export type OpDef = {
  entity: string;
  kind: "create" | "update" | "delete" | "action";
  schema: z.ZodType;
  /** Calls the existing use case. Throws the use case's domain errors untouched. */
  apply: (ctx: Ctx, payload: unknown) => Promise<unknown>;
  /** The affected row's id (a uuid) for SyncMetadata; falls back to the opId. */
  entityId: (payload: unknown, result: unknown) => string | undefined;
};

const pick = (v: unknown, key: string): string | undefined => {
  const x = (v as Record<string, unknown> | null | undefined)?.[key];
  return typeof x === "string" ? x : undefined;
};
const idOfPayload = (payload: unknown) => pick(payload, "id");
const idOfResult = (_p: unknown, result: unknown) => pick(result, "id");

function def<S extends z.ZodType>(
  name: OpName,
  schema: S,
  apply: (ctx: Ctx, payload: z.input<S>) => Promise<unknown>,
  entityId: OpDef["entityId"] = idOfPayload,
): OpDef {
  return { ...OP_DEFS[name], schema, apply: apply as OpDef["apply"], entityId };
}

const activity = (name: OpName, schema: z.ZodType, fn: (ctx: Ctx, p: never) => Promise<unknown>) =>
  def(name, schema, fn as (ctx: Ctx, p: unknown) => Promise<unknown>);

/**
 * name -> { schema, apply }. Each apply calls the existing use case through its module's public
 * index: no business logic lives here, so offline and online writes behave identically.
 * Completeness (every OP_NAMES entry present) is unit-tested.
 */
export const REGISTRY: Record<OpName, OpDef> = {
  "water.log": def("water.log", logWaterSchema, logWater),
  "water.undo": def("water.undo", undoWaterSchema, undoWater),
  "food.log": def("food.log", logFoodSchema, logFood),
  "food.updateQuantity": def("food.updateQuantity", updateEntryQuantitySchema, updateEntryQuantity),
  "food.delete": def("food.delete", deleteEntrySchema, deleteEntry),
  "activity.start": activity("activity.start", transitionRefSchema, startActivity),
  "activity.pause": activity("activity.pause", transitionRefSchema, pauseActivity),
  "activity.resume": activity("activity.resume", transitionRefSchema, resumeActivity),
  "activity.complete": activity("activity.complete", transitionRefSchema, completeActivity),
  "activity.completeNow": activity("activity.completeNow", completeNowSchema, completeNow),
  "activity.completeAsPlanned": activity("activity.completeAsPlanned", activityRefSchema, completeAsPlanned),
  "activity.skip": activity("activity.skip", skipActivitySchema, skipActivity),
  "activity.reopen": activity("activity.reopen", transitionRefSchema, reopenActivity),
  "set.log": def("set.log", logSetSchema, logSet, (p, r) => pick(p, "id") ?? pick((r as { set?: unknown })?.set, "id")),
  "set.delete": def("set.delete", deleteSetSchema, deleteSet),
  "session.start": def("session.start", startSessionSchema, startSession),
  "checkIn.save": def("checkIn.save", saveCheckInSchema, saveCheckIn, idOfResult),
  "pain.log": def("pain.log", logPainSchema, logPain),
  "metric.add": def("metric.add", addMetricSchema, addMetric),
  "measurement.add": def("measurement.add", addMeasurementSchema, addMeasurement),
  "sleep.upsert": def("sleep.upsert", upsertSleepLogSchema, upsertSleepLog, (p, r) => idOfResult(p, r) ?? idOfPayload(p)),
  // Steps are keyed by (date, source); the use case returns no row id, so SyncMetadata uses the opId.
  "steps.upsert": def("steps.upsert", upsertStepsSchema, upsertSteps, () => undefined),
};

export function getOpDef(name: string): OpDef | undefined {
  return Object.hasOwn(REGISTRY, name) ? REGISTRY[name as OpName] : undefined;
}
