import type { Ctx } from "@/lib/context";
import { NotFoundError } from "@/lib/errors";
import { addDays, fromDbDate } from "@/lib/local-date";
import { instantToLocalMinute, todayIn } from "@/lib/time";
import { getSummaries, getTrainingData, loadTargets } from "@/modules/analytics";
import { daysBetween, monthBounds } from "@/modules/analytics/domain/dates";
import {
  checkInRows,
  painRows,
  sleepRows,
} from "@/modules/analytics/infrastructure/analytics-repository";
import { compareMeasurements, SITE_LABEL, type MeasurementSiteKey } from "@/modules/metrics";
import { recoveryScore } from "@/modules/recovery/domain/checkin";
import { vacationDatesInRange } from "@/modules/vacation/application/vacations";
import { buildStatements, type ReportStatements } from "../domain/rules";
import { comparisonPeriod, monthTitle, weekTitle } from "../domain/periods";
import { computePeriodStats, type PeriodInputs } from "../domain/compute";
import type { MeasurementChange, PeriodStats } from "../domain/stats";
import { workoutActivities } from "../infrastructure/reports-repository";
import {
  monthlyReportSchema,
  weeklyReportSchema,
  type MonthlyReportInput,
  type WeeklyReportInput,
} from "../schemas";

export type Report = {
  kind: "week" | "month";
  /** The Monday of the week, or "YYYY-MM". */
  key: string;
  title: string;
  /** The whole period. */
  from: string;
  to: string;
  /** Last day counted: `to`, or today when the period is still running. */
  through: string;
  inProgress: boolean;
  previous: { from: string; to: string } | null;
  stats: PeriodStats;
  previousStats: PeriodStats | null;
  statements: ReportStatements;
  measurementChanges: MeasurementChange[];
};

const mod1440 = (n: number) => ((n % 1440) + 1440) % 1440;

async function buildReport(ctx: Ctx, kind: "week" | "month", key: string, from: string, to: string): Promise<Report> {
  const today = todayIn(ctx.tz);
  if (from > today) throw new NotFoundError("Report");
  const through = to < today ? to : today;
  const elapsed = daysBetween(from, through);
  const prev = comparisonPeriod(kind, key, elapsed);

  // One read per source over the whole span, sliced per period below.
  const spanFrom = [prev.from, addDays(through, -27)].reduce((a, b) => (a < b ? a : b));
  const [summaries, targets, training, workouts, sleep, checkIns, pain, vacationDates] = await Promise.all([
    getSummaries(ctx, { from: spanFrom, to: through }),
    loadTargets(ctx.userId),
    getTrainingData(ctx, prev.from, through),
    workoutActivities(ctx.userId, prev.from, through),
    sleepRows(ctx.userId, prev.from, through),
    checkInRows(ctx.userId, prev.from, through),
    painRows(ctx.userId, prev.from, through),
    vacationDatesInRange(ctx.userId, spanFrom, through),
  ]);

  const weightSeries = summaries.map((d) => ({ date: d.date, value: d.weightKg }));
  const nights = sleep.map((n) => {
    const wakeDate = fromDbDate(n.wakeDate);
    return {
      date: wakeDate,
      durationMin: n.durationMin,
      bedtimeMinute: mod1440(instantToLocalMinute(n.bedtimeAt, wakeDate, ctx.tz)),
      wakeMinute: mod1440(instantToLocalMinute(n.wakeAt, wakeDate, ctx.tz)),
    };
  });
  const scores = checkIns.flatMap((c) => {
    const s = recoveryScore(c);
    return s === null ? [] : [{ date: fromDbDate(c.localDate), score: s }];
  });

  const inputsFor = (pFrom: string, pTo: string): PeriodInputs => {
    const within = (d: string) => d >= pFrom && d <= pTo;
    return {
      from: pFrom,
      to: pTo,
      today,
      days: summaries.filter((d) => within(d.date)),
      weightSeries: weightSeries.filter((d) => d.date <= pTo),
      sessions: training.sessions.filter((s) => within(s.date)),
      runs: training.runs.filter((r) => within(r.date)),
      sets: training.sets.filter((s) => within(s.date)),
      workouts: workouts.filter((w) => within(w.date)),
      nights: nights.filter((n) => within(n.date)),
      recoveryScores: scores.filter((s) => within(s.date)).map((s) => s.score),
      pain: pain.filter((p) => within(fromDbDate(p.localDate))).map((p) => ({ date: fromDbDate(p.localDate), area: p.bodyArea, intensity: p.intensity })),
      targetsOn: targets.on,
      vacationDates,
    };
  };

  const stats = computePeriodStats(inputsFor(from, through));
  const previousStats = computePeriodStats(inputsFor(prev.from, prev.to));

  let measurementChanges: MeasurementChange[] = [];
  if (kind === "month") {
    const prevEnd = addDays(from, -1);
    const compared = await compareMeasurements(ctx, { dateA: prevEnd, dateB: through });
    measurementChanges = compared.flatMap((c) => {
      if (!c.b || fromLocal(c.b.measuredAt, ctx.tz) < from) return [];
      const base = SITE_LABEL[c.site as MeasurementSiteKey] ?? c.site;
      return [{ label: c.side ? `${base} (${c.side})` : base, currentCm: c.b.valueCm, deltaCm: c.deltaCm }];
    });
  }

  return {
    kind,
    key,
    title: kind === "week" ? weekTitle(key) : monthTitle(key),
    from,
    to,
    through,
    inProgress: through < to,
    previous: prev,
    stats,
    previousStats,
    statements: buildStatements(stats, previousStats, kind, measurementChanges),
    measurementChanges,
  };
}

const fromLocal = (iso: string, tz: string) => todayIn(tz, new Date(iso));

/** The week starting on `weekStart` (a Monday), against the week before. A week still running is compared over the same elapsed days. */
export async function getWeeklyReport(ctx: Ctx, raw: WeeklyReportInput): Promise<Report> {
  const { weekStart } = weeklyReportSchema.parse(raw);
  return buildReport(ctx, "week", weekStart, weekStart, addDays(weekStart, 6));
}

/** The calendar month "YYYY-MM", against the month before, with measurement changes. */
export async function getMonthlyReport(ctx: Ctx, raw: MonthlyReportInput): Promise<Report> {
  const { month } = monthlyReportSchema.parse(raw);
  const { from, to } = monthBounds(month);
  return buildReport(ctx, "month", month, from, to);
}
