import type { Ctx } from "@/lib/context";
import { addDays, fromDbDate } from "@/lib/local-date";
import { formatMinute, todayIn } from "@/lib/time";
import { getSummaries } from "@/modules/analytics";
import { getNutritionDay } from "@/modules/nutrition";
import { getBodyOverview } from "@/modules/metrics";
import { getCheckIn, listPain } from "@/modules/recovery";
import { getWeeklyReport } from "@/modules/reports";
import { getSleepRange } from "@/modules/sleep";
import { getStepsRange } from "@/modules/steps";
import { sessionVolume } from "@/modules/training";
import { aggregateSummaries } from "../domain/aggregate";
import * as repo from "../infrastructure/health-repository";
import type { DailyQuery, MeasurementsQuery, RangeQuery, WeekQuery } from "../schemas";

/** Units of every number in the API. Also returned with each response. */
export const API_UNITS = {
  weight: "kg",
  length: "cm",
  distance: "m",
  volume: "ml",
  energy: "kcal",
  macros: "g",
  duration: "sec unless the field name ends _min",
  steps: "count",
  clock_minutes: "minutes since local midnight",
  timestamps: "ISO 8601 UTC",
  dates: "YYYY-MM-DD, local to `timezone`",
} as const;

const frame = (ctx: Ctx) => ({ timezone: ctx.tz, units: API_UNITS, generatedAt: new Date().toISOString() });
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
const localDateOf = (d: Date, tz: string) => todayIn(tz, d);

// ---- /health/summary

export async function healthSummary(ctx: Ctx, q: RangeQuery) {
  const rows = await getSummaries(ctx, q);
  return { ...frame(ctx), range: { from: q.from, to: q.to, days: days(q.from, q.to) }, aggregates: aggregateSummaries(rows), days: rows };
}

// ---- training (also used by /health/daily)

async function trainingSessions(ctx: Ctx, from: string, to: string) {
  const rows = await repo.trainingSessions(ctx.userId, from, to);
  return rows.map((s) => {
    const working = s.exercises.flatMap((e) => e.sets.filter((x) => x.kind !== "warmup"));
    return {
      id: s.id,
      kind: s.kind,
      status: s.status,
      localDate: fromDbDate(s.localDate),
      startedAt: s.startedAt.toISOString(),
      endedAt: s.endedAt?.toISOString() ?? null,
      pausedMs: s.pausedMs,
      durationSec: s.durationSec,
      rpe: s.rpe,
      notes: s.notes,
      templateId: s.sessionTemplateId,
      templateName: s.sessionTemplate?.name ?? null,
      planId: s.planId,
      weekNumber: s.weekNumber,
      volumeKg: sessionVolume(working),
      run:
        s.kind === "run"
          ? {
              environment: s.runEnvironment,
              runType: s.runType,
              distanceM: s.distanceM,
              durationSec: s.durationSec,
              avgHr: s.avgHr,
              maxHr: s.maxHr,
              surface: s.surface,
              discomfortNote: s.discomfortNote,
            }
          : null,
      exercises: s.exercises.map((e) => ({
        id: e.id,
        exerciseId: e.exerciseId,
        name: e.exercise.name,
        order: e.order,
        substitutedFromExerciseId: e.substitutedFromExerciseId,
        notes: e.notes,
        sets: e.sets.map((x) => ({
          id: x.id,
          setIndex: x.setIndex,
          kind: x.kind,
          reps: x.reps,
          weightKg: x.weightKg,
          durationSec: x.durationSec,
          distanceM: x.distanceM,
          rpe: x.rpe,
          completedAt: x.completedAt.toISOString(),
          notes: x.notes,
        })),
      })),
      intervals: s.intervals.map((i) => ({
        id: i.id,
        order: i.order,
        type: i.type,
        plannedSec: i.plannedSec,
        actualSec: i.actualSec,
        distanceM: i.distanceM,
        avgHr: i.avgHr,
      })),
    };
  });
}

export async function healthTraining(ctx: Ctx, q: RangeQuery) {
  const [sessions, records] = await Promise.all([
    trainingSessions(ctx, q.from, q.to),
    repo.personalRecords(ctx.userId, q.from, q.to, ctx.tz),
  ]);
  return {
    ...frame(ctx),
    range: { from: q.from, to: q.to, days: days(q.from, q.to) },
    sessions,
    personalRecords: records.map((r) => ({
      id: r.id,
      exerciseId: r.exerciseId,
      exerciseName: r.exercise.name,
      type: r.type,
      qualifier: r.qualifier,
      value: r.value,
      unit: r.unit,
      achievedAt: r.achievedAt.toISOString(),
      localDate: localDateOf(r.achievedAt, ctx.tz),
      sessionId: r.sessionId,
      setId: r.setId,
    })),
  };
}

// ---- /health/nutrition

export async function healthNutrition(ctx: Ctx, q: RangeQuery) {
  const [summaries, meals] = await Promise.all([getSummaries(ctx, q), repo.meals(ctx.userId, q.from, q.to)]);
  return {
    ...frame(ctx),
    range: { from: q.from, to: q.to, days: days(q.from, q.to) },
    days: summaries.map((d) => ({
      date: d.date,
      kcal: d.kcal,
      proteinG: d.proteinG,
      carbsG: d.carbsG,
      fatG: d.fatG,
      fibreG: d.fibreG,
      waterMl: d.waterMl,
    })),
    meals: meals.map((m) => {
      const entries = m.entries.map((e) => ({
        id: e.id,
        name: e.food?.name ?? e.recipe?.name ?? e.customName ?? "Food",
        foodId: e.foodId,
        recipeId: e.recipeId,
        servingId: e.servingId,
        quantity: e.quantity,
        unit: e.unit,
        grams: e.grams,
        kcal: e.kcal,
        proteinG: e.proteinG,
        carbsG: e.carbsG,
        fatG: e.fatG,
        fibreG: e.fibreG,
        isEstimate: e.isEstimate,
        loggedAt: e.loggedAt.toISOString(),
      }));
      const sum = (pick: (e: (typeof entries)[number]) => number | null) => {
        const v = entries.map(pick).filter((x): x is number => x !== null);
        return v.length === 0 ? null : Math.round(v.reduce((a, b) => a + b, 0) * 10) / 10;
      };
      return {
        id: m.id,
        localDate: fromDbDate(m.localDate),
        type: m.type,
        label: m.label,
        loggedAt: m.loggedAt.toISOString(),
        notes: m.notes,
        totals: { kcal: sum((e) => e.kcal), proteinG: sum((e) => e.proteinG), carbsG: sum((e) => e.carbsG), fatG: sum((e) => e.fatG), fibreG: sum((e) => e.fibreG) },
        entries,
      };
    }),
  };
}

// ---- /health/measurements

export async function healthMeasurements(ctx: Ctx, q: MeasurementsQuery) {
  const to = q.to ?? todayIn(ctx.tz);
  const from = q.from ?? addDays(to, -89);
  const [overview, metricRows, measurementRows] = await Promise.all([
    getBodyOverview(ctx),
    repo.metricRows(ctx.userId, from, to, ctx.tz),
    repo.measurementRows(ctx.userId, from, to, ctx.tz),
  ]);

  const metricSeries = new Map<string, { type: string; unit: string; points: unknown[] }>();
  for (const r of metricRows) {
    const s = metricSeries.get(r.type) ?? { type: r.type, unit: r.unit, points: [] };
    s.points.push({ id: r.id, value: r.value, measuredAt: r.measuredAt.toISOString(), localDate: localDateOf(r.measuredAt, ctx.tz), source: r.source, notes: r.notes });
    metricSeries.set(r.type, s);
  }
  const measurementSeries = new Map<string, { site: string; side: string | null; unit: "cm"; points: unknown[] }>();
  for (const r of measurementRows) {
    const key = `${r.site}:${r.side ?? ""}`;
    const s = measurementSeries.get(key) ?? { site: r.site, side: r.side, unit: "cm" as const, points: [] };
    s.points.push({
      id: r.id,
      valueCm: r.valueCm,
      enteredValue: r.enteredValue,
      enteredUnit: r.enteredUnit,
      measuredAt: r.measuredAt.toISOString(),
      localDate: localDateOf(r.measuredAt, ctx.tz),
      source: r.source,
      notes: r.notes,
    });
    measurementSeries.set(key, s);
  }

  return {
    ...frame(ctx),
    range: { from, to, days: days(from, to) },
    latest: {
      metrics: overview.metrics.map((m) => ({
        type: m.type,
        value: m.latest.value,
        unit: m.latest.unit,
        measuredAt: m.latest.measuredAt,
        localDate: localDateOf(new Date(m.latest.measuredAt), ctx.tz),
        source: m.latest.source,
        isEstimate: m.latest.isEstimate,
        rolling7: m.rolling7,
        count: m.count,
        trend: m.trend,
      })),
      measurements: overview.measurements.map((m) => ({
        site: m.site,
        side: m.side,
        valueCm: m.latest.valueCm,
        measuredAt: m.latest.measuredAt,
        localDate: localDateOf(new Date(m.latest.measuredAt), ctx.tz),
        baselineCm: m.baselineCm,
        deltaCm: m.deltaCm,
        count: m.count,
      })),
    },
    series: { metrics: [...metricSeries.values()], measurements: [...measurementSeries.values()] },
  };
}

// ---- /health/weekly-report

export async function healthWeeklyReport(ctx: Ctx, q: WeekQuery) {
  const report = await getWeeklyReport(ctx, { weekStart: q.week });
  return { ...frame(ctx), week: { start: q.week, end: addDays(q.week, 6) }, report };
}

// ---- /health/daily

export async function healthDaily(ctx: Ctx, q: DailyQuery) {
  const date = q.date;
  const [summaries, plan, nutrition, sleep, checkIn, steps, sessions, pain] = await Promise.all([
    getSummaries(ctx, { from: date, to: date }),
    repo.dayPlan(ctx.userId, date),
    getNutritionDay(ctx, { localDate: date }),
    getSleepRange(ctx, { from: date, to: date }),
    getCheckIn(ctx, date),
    getStepsRange(ctx, { from: date, to: date }),
    trainingSessions(ctx, date, date),
    listPain(ctx, { from: date, to: date, includeResolved: true, limit: 500 }),
  ]);

  const night = sleep.days[0]?.night ?? null;
  return {
    ...frame(ctx),
    date,
    summary: summaries[0] ?? null,
    activities: plan
      ? {
          planId: plan.id,
          template: plan.sourceTemplate?.name ?? null,
          notes: plan.notes,
          items: plan.activities.map((a) => ({
            id: a.id,
            title: a.title,
            category: a.category,
            status: a.status,
            planned: {
              startMinute: a.plannedStartMinute,
              endMinute: a.plannedEndMinute,
              start: formatMinute(a.plannedStartMinute),
              end: formatMinute(a.plannedEndMinute),
            },
            actual: {
              startAt: a.actualStartAt?.toISOString() ?? null,
              endAt: a.actualEndAt?.toISOString() ?? null,
              durationMin: a.actualDurationMin,
            },
            isFixed: a.isFixed,
            isOptional: a.isOptional,
            trainingSessionId: a.trainingSessionId,
            mealId: a.mealId,
            notes: a.notes,
          })),
        }
      : null,
    nutrition: {
      totals: nutrition.totals,
      targets: nutrition.targets,
      meals: nutrition.meals
        .filter((m) => m.entries.length > 0)
        .map((m) => ({
          type: m.type,
          mealId: m.mealId,
          loggedAt: m.loggedAt,
          totals: m.totals,
          entries: m.entries.map((e) => ({
            id: e.id,
            name: e.name,
            foodId: e.foodId,
            recipeId: e.recipeId,
            quantity: e.quantity,
            unit: e.unit,
            grams: e.grams,
            ...e.macros,
            isEstimate: e.isEstimate,
          })),
        })),
    },
    water: { totalMl: nutrition.water.totalMl, targetMl: nutrition.water.targetMl, logs: nutrition.water.logs },
    sleep: night
      ? {
          id: night.id,
          wakeDate: night.wakeDate,
          bedtimeAt: night.bedtimeAt,
          onsetAt: night.onsetAt,
          wakeAt: night.wakeAt,
          durationMin: night.durationMin,
          awakenings: night.awakenings,
          quality: night.quality,
          notes: night.notes,
          target: sleep.targets,
        }
      : null,
    checkIn,
    steps: steps.days[0] ?? null,
    training: sessions,
    pain,
  };
}
