import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { INSIGHT_METRICS } from "./domain/catalog";

export const MAX_RANGE_DAYS = 400;

export const summariesSchema = z.object({
  from: localDateSchema,
  to: localDateSchema,
  /** Recompute every day in the range regardless of staleness. */
  refresh: z.boolean().optional(),
});
export type SummariesInput = z.input<typeof summariesSchema>;

export const recomputeSchema = z.object({ from: localDateSchema, to: localDateSchema });
export type RecomputeInput = z.input<typeof recomputeSchema>;

export const INSIGHT_RANGES = ["7d", "30d", "90d", "custom"] as const;
export type InsightRange = (typeof INSIGHT_RANGES)[number];

export const insightsSchema = z.object({
  range: z.enum(INSIGHT_RANGES).default("30d"),
  from: localDateSchema.optional(),
  to: localDateSchema.optional(),
  compare: z.boolean().default(false),
});
export type InsightsInput = z.input<typeof insightsSchema>;

export const metricDetailSchema = z.object({
  metric: z.enum(INSIGHT_METRICS),
  from: localDateSchema,
  to: localDateSchema,
});
export type MetricDetailInput = z.input<typeof metricDetailSchema>;
