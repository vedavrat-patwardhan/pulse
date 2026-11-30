import type { BodyMeasurement, HealthMetric } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { localDayBounds } from "@/lib/time";
import {
  isEstimateSource,
  measurementKey,
  rollingAverage,
  summarizeMetric,
  toCanonical,
  trendLabel,
  METRIC_TYPES,
  type Delta,
  type MetricType,
  type TrendLabel,
} from "../domain/metrics";
import { inToCm, round } from "../domain/units";
import {
  addMeasurementSchema,
  addMetricSchema,
  compareMeasurementsSchema,
  metricSeriesSchema,
  refSchema,
  updateMeasurementSchema,
  updateMetricSchema,
  type AddMeasurementInput,
  type AddMetricInput,
  type CompareMeasurementsInput,
  type MetricSeriesInput,
  type RefInput,
  type UpdateMeasurementInput,
  type UpdateMetricInput,
} from "../schemas";

export type Metric = {
  id: string;
  type: MetricType;
  /** Canonical unit (kg, %, bpm, ...). */
  value: number;
  unit: string;
  measuredAt: string;
  source: string;
  isEstimate: boolean;
  notes: string | null;
  version: number;
};

export type Measurement = {
  id: string;
  site: string;
  side: "left" | "right" | null;
  valueCm: number;
  enteredValue: number;
  enteredUnit: string;
  measuredAt: string;
  source: string;
  notes: string | null;
  version: number;
};

function toMetric(r: HealthMetric): Metric {
  return {
    id: r.id,
    type: r.type as MetricType,
    value: r.value,
    unit: r.unit,
    measuredAt: r.measuredAt.toISOString(),
    source: r.source,
    isEstimate: isEstimateSource(r.type as MetricType, r.source),
    notes: r.notes,
    version: r.version,
  };
}

function toMeasurement(r: BodyMeasurement): Measurement {
  return {
    id: r.id,
    site: r.site,
    side: r.side === "left" || r.side === "right" ? r.side : null,
    valueCm: r.valueCm,
    enteredValue: r.enteredValue,
    enteredUnit: r.enteredUnit,
    measuredAt: r.measuredAt.toISOString(),
    source: r.source,
    notes: r.notes,
    version: r.version,
  };
}

// ---- health metrics

function metricData(v: { type: MetricType; value: number; unit: string; measuredAt?: Date; source: string; notes?: string | null }) {
  const canon = toCanonical(v.type, v.value, v.unit);
  return {
    type: v.type,
    value: canon.value,
    unit: canon.unit,
    measuredAt: v.measuredAt ?? new Date(),
    source: v.source,
    notes: v.notes || null,
  };
}

function assertNotFuture(at: Date | undefined) {
  if (at && at.getTime() > Date.now() + 5 * 60_000) throw new InvalidInputError("That time is in the future.");
}

/** Stores the value in canonical units. A retry with the same client id returns the existing row. */
export async function addMetric(ctx: Ctx, raw: AddMetricInput): Promise<Metric> {
  const input = addMetricSchema.parse(raw);
  assertNotFuture(input.measuredAt);
  const existing = await db.healthMetric.findFirst({ where: { id: input.id, userId: ctx.userId } });
  if (existing) return toMetric(existing);
  const row = await db.healthMetric.create({ data: { id: input.id, userId: ctx.userId, ...metricData(input) } });
  return toMetric(row);
}

export async function updateMetric(ctx: Ctx, raw: UpdateMetricInput): Promise<Metric> {
  const input = updateMetricSchema.parse(raw);
  assertNotFuture(input.measuredAt);
  const row = await db.$transaction(async (tx) => {
    const before = await tx.healthMetric.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
    if (!before) throw new NotFoundError("HealthMetric");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("HealthMetric", before.id, before.version);
    }
    const res = await tx.healthMetric.updateMany({
      where: { id: before.id, userId: ctx.userId, version: before.version },
      data: { ...metricData({ ...input, measuredAt: input.measuredAt ?? before.measuredAt }), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("HealthMetric", before.id, before.version + 1);
    const after = await tx.healthMetric.findFirstOrThrow({ where: { id: before.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: "health_metric", entityId: before.id, action: "update", before, after, actor: "user" });
    return after;
  });
  return toMetric(row);
}

export async function deleteMetric(ctx: Ctx, raw: RefInput): Promise<{ id: string }> {
  const input = refSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const before = await tx.healthMetric.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
    if (!before) throw new NotFoundError("HealthMetric");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("HealthMetric", before.id, before.version);
    }
    await tx.healthMetric.updateMany({ where: { id: before.id, userId: ctx.userId }, data: { deletedAt: new Date(), version: { increment: 1 } } });
    await writeAudit(tx, { userId: ctx.userId, entity: "health_metric", entityId: before.id, action: "delete", before, actor: "user" });
  });
  return { id: input.id };
}

// ---- body measurements

function measurementData(v: { site: string; side?: "left" | "right" | null; value: number; unit: "cm" | "in"; measuredAt?: Date; source: string; notes?: string | null }) {
  return {
    site: v.site as BodyMeasurement["site"],
    side: v.side ?? null,
    valueCm: round(v.unit === "in" ? inToCm(v.value) : v.value, 2),
    enteredValue: v.value,
    enteredUnit: v.unit,
    measuredAt: v.measuredAt ?? new Date(),
    source: v.source,
    notes: v.notes || null,
  };
}

export async function addMeasurement(ctx: Ctx, raw: AddMeasurementInput): Promise<Measurement> {
  const input = addMeasurementSchema.parse(raw);
  assertNotFuture(input.measuredAt);
  const existing = await db.bodyMeasurement.findFirst({ where: { id: input.id, userId: ctx.userId } });
  if (existing) return toMeasurement(existing);
  const row = await db.bodyMeasurement.create({ data: { id: input.id, userId: ctx.userId, ...measurementData(input) } });
  return toMeasurement(row);
}

export async function updateMeasurement(ctx: Ctx, raw: UpdateMeasurementInput): Promise<Measurement> {
  const input = updateMeasurementSchema.parse(raw);
  assertNotFuture(input.measuredAt);
  const row = await db.$transaction(async (tx) => {
    const before = await tx.bodyMeasurement.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
    if (!before) throw new NotFoundError("BodyMeasurement");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("BodyMeasurement", before.id, before.version);
    }
    const res = await tx.bodyMeasurement.updateMany({
      where: { id: before.id, userId: ctx.userId, version: before.version },
      data: { ...measurementData({ ...input, measuredAt: input.measuredAt ?? before.measuredAt }), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("BodyMeasurement", before.id, before.version + 1);
    const after = await tx.bodyMeasurement.findFirstOrThrow({ where: { id: before.id, userId: ctx.userId } });
    await writeAudit(tx, { userId: ctx.userId, entity: "body_measurement", entityId: before.id, action: "update", before, after, actor: "user" });
    return after;
  });
  return toMeasurement(row);
}

export async function deleteMeasurement(ctx: Ctx, raw: RefInput): Promise<{ id: string }> {
  const input = refSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const before = await tx.bodyMeasurement.findFirst({ where: { id: input.id, userId: ctx.userId, deletedAt: null } });
    if (!before) throw new NotFoundError("BodyMeasurement");
    if (input.baseVersion !== undefined && before.version !== input.baseVersion) {
      throw new ConflictError("BodyMeasurement", before.id, before.version);
    }
    await tx.bodyMeasurement.updateMany({ where: { id: before.id, userId: ctx.userId }, data: { deletedAt: new Date(), version: { increment: 1 } } });
    await writeAudit(tx, { userId: ctx.userId, entity: "body_measurement", entityId: before.id, action: "delete", before, actor: "user" });
  });
  return { id: input.id };
}

// ---- reads

export type MetricOverview = {
  type: MetricType;
  latest: Metric;
  /** 7-day average as of the latest entry; null with fewer than 4 entries in the window. */
  rolling7: number | null;
  sinceBaseline: Delta | null;
  vs30d: Delta | null;
  count: number;
  trend: TrendLabel;
};

export type MeasurementOverview = {
  site: string;
  side: "left" | "right" | null;
  latest: Measurement;
  /** First ever entry in cm. */
  baselineCm: number;
  deltaCm: number | null;
  count: number;
};

export type BodyOverview = {
  metrics: MetricOverview[];
  measurements: MeasurementOverview[];
};

/** Latest per metric type/site with source, 7-day average, and deltas vs the first entry and 30 days earlier. */
export async function getBodyOverview(ctx: Ctx): Promise<BodyOverview> {
  const [metricRows, measurementRows] = await Promise.all([
    db.healthMetric.findMany({ where: { userId: ctx.userId, deletedAt: null }, orderBy: { measuredAt: "asc" } }),
    db.bodyMeasurement.findMany({ where: { userId: ctx.userId, deletedAt: null }, orderBy: { measuredAt: "asc" } }),
  ]);
  const now = new Date();

  const metrics: MetricOverview[] = [];
  for (const type of METRIC_TYPES) {
    const rows = metricRows.filter((r) => r.type === type);
    if (rows.length === 0) continue;
    const points = rows.map((r) => ({ at: r.measuredAt, value: r.value }));
    const s = summarizeMetric(points, 30);
    const latestRow = rows[rows.length - 1]!;
    metrics.push({
      type,
      latest: toMetric(latestRow),
      rolling7: s.rolling,
      sinceBaseline: s.sinceBaseline,
      vs30d: s.vsDaysAgo,
      count: s.count,
      trend: trendLabel(points, now),
    });
  }

  const groups = new Map<string, BodyMeasurement[]>();
  for (const r of measurementRows) {
    const k = measurementKey(r.site, r.side);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const measurements: MeasurementOverview[] = [...groups.values()].map((rows) => {
    const first = rows[0]!;
    const last = rows[rows.length - 1]!;
    return {
      site: last.site,
      side: last.side === "left" || last.side === "right" ? last.side : null,
      latest: toMeasurement(last),
      baselineCm: first.valueCm,
      deltaCm: rows.length > 1 ? round(last.valueCm - first.valueCm, 2) : null,
      count: rows.length,
    };
  });
  return { metrics, measurements };
}

export type SeriesPoint = {
  id: string;
  at: string;
  value: number;
  source: string;
  notes: string | null;
  version: number;
  /** 7-day rolling average ending at this point; null with fewer than 4 entries in the window. */
  rolling7: number | null;
};

export type MetricSeries = { kind: "metric" | "measurement"; unit: string; points: SeriesPoint[] };

/** Entries (oldest first) with their rolling averages. Values are canonical (kg / cm). */
export async function getMetricSeries(ctx: Ctx, raw: MetricSeriesInput): Promise<MetricSeries> {
  const input = metricSeriesSchema.parse(raw);
  const from = localDayBounds(input.from, ctx.tz).start;
  const to = localDayBounds(input.to, ctx.tz).end;
  const when = { gte: from, lt: to };

  if (input.type) {
    // Rolling windows need history before `from`, so read a week earlier and trim afterwards.
    const rows = await db.healthMetric.findMany({
      where: { userId: ctx.userId, deletedAt: null, type: input.type, measuredAt: { gte: new Date(from.getTime() - 7 * 86_400_000), lt: to } },
      orderBy: { measuredAt: "asc" },
    });
    const pts = rows.map((r) => ({ at: r.measuredAt, value: r.value }));
    return {
      kind: "metric",
      unit: rows[0]?.unit ?? "",
      points: rows
        .filter((r) => r.measuredAt >= from)
        .map((r) => ({
          id: r.id, at: r.measuredAt.toISOString(), value: r.value, source: r.source, notes: r.notes, version: r.version,
          rolling7: rollingAverage(pts, r.measuredAt),
        })),
    };
  }

  const rows = await db.bodyMeasurement.findMany({
    where: { userId: ctx.userId, deletedAt: null, site: input.site, side: input.side ?? null, measuredAt: when },
    orderBy: { measuredAt: "asc" },
  });
  return {
    kind: "measurement",
    unit: "cm",
    points: rows.map((r) => ({
      id: r.id, at: r.measuredAt.toISOString(), value: r.valueCm, source: r.source, notes: r.notes, version: r.version, rolling7: null,
    })),
  };
}

export type MeasurementComparison = {
  site: string;
  side: "left" | "right" | null;
  a: Measurement | null;
  b: Measurement | null;
  deltaCm: number | null;
};

/** For each site/side: the latest measurement at or before the end of each date, and the change A -> B. */
export async function compareMeasurements(ctx: Ctx, raw: CompareMeasurementsInput): Promise<MeasurementComparison[]> {
  const { dateA, dateB } = compareMeasurementsSchema.parse(raw);
  const endA = localDayBounds(dateA, ctx.tz).end;
  const endB = localDayBounds(dateB, ctx.tz).end;
  const rows = await db.bodyMeasurement.findMany({
    where: { userId: ctx.userId, deletedAt: null, measuredAt: { lt: endA > endB ? endA : endB } },
    orderBy: { measuredAt: "asc" },
  });
  const keys = new Map<string, { site: string; side: "left" | "right" | null }>();
  for (const r of rows) {
    const side = r.side === "left" || r.side === "right" ? r.side : null;
    keys.set(measurementKey(r.site, side), { site: r.site, side });
  }
  const pick = (site: string, side: string | null, end: Date) =>
    [...rows].reverse().find((r) => r.site === site && (r.side ?? null) === side && r.measuredAt < end) ?? null;
  return [...keys.values()].map(({ site, side }) => {
    const a = pick(site, side, endA);
    const b = pick(site, side, endB);
    return {
      site,
      side,
      a: a ? toMeasurement(a) : null,
      b: b ? toMeasurement(b) : null,
      deltaCm: a && b ? round(b.valueCm - a.valueCm, 2) : null,
    };
  });
}
