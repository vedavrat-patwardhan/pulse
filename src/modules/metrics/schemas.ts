import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { MEASUREMENT_SITES, METRIC_TYPES, isUnitValidFor, METRIC_RANGE, toCanonical } from "./domain/metrics";

const uuid = z.uuid();
const baseVersion = z.number().int().min(1).optional();
const source = z.string().trim().min(1).max(80).default("manual");
const notes = z.string().trim().max(1000).nullish();

const metricFields = {
  type: z.enum(METRIC_TYPES),
  value: z.number().finite().positive(),
  unit: z.string().trim().min(1).max(20),
  measuredAt: z.coerce.date().optional(),
  source,
  notes,
};

/** Checks the unit suits the type and the canonical value is plausible. */
function checkMetric(v: { type: (typeof METRIC_TYPES)[number]; value: number; unit: string }, ctx: z.RefinementCtx) {
  if (!isUnitValidFor(v.type, v.unit)) {
    ctx.addIssue({ code: "custom", path: ["unit"], message: `Unit ${v.unit} doesn't fit this measurement` });
    return;
  }
  const { value } = toCanonical(v.type, v.value, v.unit);
  const [min, max] = METRIC_RANGE[v.type];
  if (value < min || value > max) ctx.addIssue({ code: "custom", path: ["value"], message: "That value looks out of range" });
}

export const addMetricSchema = z.object({ id: uuid, ...metricFields }).superRefine(checkMetric);
export type AddMetricInput = z.input<typeof addMetricSchema>;

export const updateMetricSchema = z.object({ id: uuid, baseVersion, ...metricFields }).superRefine(checkMetric);
export type UpdateMetricInput = z.input<typeof updateMetricSchema>;

export const refSchema = z.object({ id: uuid, baseVersion });
export type RefInput = z.input<typeof refSchema>;

const measurementFields = {
  site: z.enum(MEASUREMENT_SITES),
  side: z.enum(["left", "right"]).nullish(),
  value: z.number().finite().min(5).max(400),
  unit: z.enum(["cm", "in"]),
  measuredAt: z.coerce.date().optional(),
  source,
  notes,
};

export const addMeasurementSchema = z.object({ id: uuid, ...measurementFields });
export type AddMeasurementInput = z.input<typeof addMeasurementSchema>;

export const updateMeasurementSchema = z.object({ id: uuid, baseVersion, ...measurementFields });
export type UpdateMeasurementInput = z.input<typeof updateMeasurementSchema>;

export const metricSeriesSchema = z
  .object({
    type: z.enum(METRIC_TYPES).optional(),
    site: z.enum(MEASUREMENT_SITES).optional(),
    side: z.enum(["left", "right"]).nullish(),
    from: localDateSchema,
    to: localDateSchema,
  })
  .refine((v) => (v.type ? 1 : 0) + (v.site ? 1 : 0) === 1, { message: "Provide either a metric type or a measurement site" });
export type MetricSeriesInput = z.input<typeof metricSeriesSchema>;

export const compareMeasurementsSchema = z.object({ dateA: localDateSchema, dateB: localDateSchema });
export type CompareMeasurementsInput = z.input<typeof compareMeasurementsSchema>;

export const PHOTO_POSES = ["front", "side", "back", "other"] as const;
export const PHOTO_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const createPhotoUploadSchema = z.object({
  id: uuid,
  pose: z.enum(PHOTO_POSES).default("front"),
  takenAt: z.coerce.date().optional(),
  contentType: z.enum(PHOTO_CONTENT_TYPES),
  bytes: z.number().int().min(1).max(MAX_PHOTO_BYTES, "Photos can be up to 10 MB"),
});
export type CreatePhotoUploadInput = z.input<typeof createPhotoUploadSchema>;

export const confirmPhotoSchema = z.object({
  id: uuid,
  widthPx: z.number().int().min(1).max(20_000),
  heightPx: z.number().int().min(1).max(20_000),
});
export type ConfirmPhotoInput = z.input<typeof confirmPhotoSchema>;
