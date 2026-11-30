import type { SleepLog } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { addDays, fromDbDate, toDbDate } from "@/lib/local-date";
import { instantToLocalMinute, plannedToInstant, todayIn } from "@/lib/time";
import {
  averageDuration,
  durationVsTarget,
  plannedVsActual,
  resolveSleepMinutes,
  sleepConsistency,
  sleepDurationMin,
  type PlannedVsActual,
  type SleepConsistency,
  type TargetPosition,
} from "../domain/sleep";
import { findById, findByWakeDate, findSleepSettings, listRange } from "../infrastructure/sleep-repository";
import {
  deleteSleepLogSchema,
  parseHHMM,
  sleepRangeSchema,
  upsertSleepLogSchema,
  type DeleteSleepLogInput,
  type SleepRangeInput,
  type UpsertSleepLogInput,
} from "../schemas";

const mod1440 = (n: number) => ((n % 1440) + 1440) % 1440;
const MAX_RANGE_DAYS = 400;

export type SleepNight = {
  id: string;
  wakeDate: string;
  bedtimeAt: string;
  onsetAt: string | null;
  wakeAt: string;
  /** Local clock minutes (0-1439) in the user's timezone. */
  bedtimeMinute: number;
  onsetMinute: number | null;
  wakeMinute: number;
  durationMin: number;
  awakenings: number | null;
  quality: number | null;
  notes: string | null;
  version: number;
};

export type SleepTargets = {
  targetMinMin: number | null;
  targetMaxMin: number | null;
  bedMinute: number | null;
  wakeMinute: number | null;
};

function toNight(row: SleepLog, tz: string): SleepNight {
  const wakeDate = fromDbDate(row.wakeDate);
  const local = (d: Date) => mod1440(instantToLocalMinute(d, wakeDate, tz));
  return {
    id: row.id,
    wakeDate,
    bedtimeAt: row.bedtimeAt.toISOString(),
    onsetAt: row.sleepOnsetAt?.toISOString() ?? null,
    wakeAt: row.wakeAt.toISOString(),
    bedtimeMinute: local(row.bedtimeAt),
    onsetMinute: row.sleepOnsetAt ? local(row.sleepOnsetAt) : null,
    wakeMinute: local(row.wakeAt),
    durationMin: row.durationMin,
    awakenings: row.awakenings,
    quality: row.quality,
    notes: row.notes,
    version: row.version,
  };
}

function resolveInstants(ctx: Ctx, input: ReturnType<typeof upsertSleepLogSchema.parse>) {
  if (input.bedtime && input.wake) {
    const m = resolveSleepMinutes({
      bedtimeMinute: parseHHMM(input.bedtime),
      onsetMinute: input.onset ? parseHHMM(input.onset) : null,
      wakeMinute: parseHHMM(input.wake),
    });
    return {
      bedtimeAt: plannedToInstant(input.wakeDate, m.bedtime, ctx.tz),
      onsetAt: m.onset === null ? null : plannedToInstant(input.wakeDate, m.onset, ctx.tz),
      wakeAt: plannedToInstant(input.wakeDate, m.wake, ctx.tz),
    };
  }
  return { bedtimeAt: input.bedtimeAt!, onsetAt: input.onsetAt ?? null, wakeAt: input.wakeAt! };
}

/**
 * Creates or replaces the night belonging to `wakeDate` (one per wake date). Duration is
 * derived on write from (onset ?? bedtime) to wake. Replacing an existing night is audited
 * and, when `baseVersion` is given, version-checked.
 */
export async function upsertSleepLog(ctx: Ctx, raw: UpsertSleepLogInput): Promise<SleepNight> {
  const input = upsertSleepLogSchema.parse(raw);
  if (input.wakeDate > todayIn(ctx.tz)) throw new InvalidInputError("Sleep can't be logged for a future date.");
  const { bedtimeAt, onsetAt, wakeAt } = resolveInstants(ctx, input);

  if (onsetAt && (onsetAt < bedtimeAt || onsetAt >= wakeAt)) {
    throw new InvalidInputError("Fell-asleep time must be between bedtime and wake time.");
  }
  if (wakeAt <= bedtimeAt) throw new InvalidInputError("Wake time must be after bedtime.");
  const durationMin = sleepDurationMin(bedtimeAt, onsetAt, wakeAt);
  if (durationMin < 1 || durationMin > 20 * 60) throw new InvalidInputError("Sleep must be between 1 minute and 20 hours.");

  const data = {
    bedtimeAt,
    sleepOnsetAt: onsetAt,
    wakeAt,
    durationMin,
    awakenings: input.awakenings ?? null,
    quality: input.quality ?? null,
    notes: input.notes || null,
  };

  const row = await db.$transaction(async (tx) => {
    const existing = await findByWakeDate(tx, ctx.userId, input.wakeDate, true);
    if (!existing) {
      return tx.sleepLog.create({
        data: { id: input.id, userId: ctx.userId, wakeDate: toDbDate(input.wakeDate), ...data },
      });
    }
    if (input.baseVersion !== undefined && existing.version !== input.baseVersion) {
      throw new ConflictError("SleepLog", existing.id, existing.version);
    }
    const res = await tx.sleepLog.updateMany({
      where: { id: existing.id, userId: ctx.userId, version: existing.version },
      data: { ...data, deletedAt: null, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("SleepLog", existing.id, existing.version + 1);
    const after = await tx.sleepLog.findFirstOrThrow({ where: { id: existing.id, userId: ctx.userId } });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "sleep_log",
      entityId: existing.id,
      action: "update",
      before: existing,
      after,
      actor: "user",
    });
    return after;
  });
  return toNight(row, ctx.tz);
}

export async function deleteSleepLog(ctx: Ctx, raw: DeleteSleepLogInput): Promise<{ id: string }> {
  const input = deleteSleepLogSchema.parse(raw);
  await db.$transaction(async (tx) => {
    const existing = await findById(tx, ctx.userId, input.id);
    if (!existing) throw new NotFoundError("SleepLog");
    if (input.baseVersion !== undefined && existing.version !== input.baseVersion) {
      throw new ConflictError("SleepLog", existing.id, existing.version);
    }
    await tx.sleepLog.updateMany({
      where: { id: existing.id, userId: ctx.userId },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "sleep_log",
      entityId: existing.id,
      action: "delete",
      before: existing,
      actor: "user",
    });
  });
  return { id: input.id };
}

export type SleepRange = {
  from: string;
  to: string;
  /** One entry per calendar day from..to; `night` is null where nothing was logged. */
  days: Array<{ date: string; night: SleepNight | null; vsTarget: TargetPosition | null; plannedVsActual: PlannedVsActual | null }>;
  stats: { nights: number; avgDurationMin: number | null; consistency: SleepConsistency };
  targets: SleepTargets;
};

export async function getSleepRange(ctx: Ctx, raw: SleepRangeInput): Promise<SleepRange> {
  const { from, to } = sleepRangeSchema.parse(raw);
  const span = (toDbDate(to).getTime() - toDbDate(from).getTime()) / 86_400_000;
  if (span < 0) throw new InvalidInputError("The range end is before its start.");
  if (span > MAX_RANGE_DAYS) throw new InvalidInputError("That range is too long.");

  const [rows, settings] = await Promise.all([listRange(db, ctx.userId, from, to), findSleepSettings(db, ctx.userId)]);
  const targets: SleepTargets = {
    targetMinMin: settings?.sleepTargetMinMin ?? null,
    targetMaxMin: settings?.sleepTargetMaxMin ?? null,
    bedMinute: settings?.bedMinute ?? null,
    wakeMinute: settings?.wakeMinute ?? null,
  };
  const byDate = new Map(rows.map((r) => [fromDbDate(r.wakeDate), toNight(r, ctx.tz)]));
  const days = Array.from({ length: span + 1 }, (_, i) => {
    const date = addDays(from, i);
    const night = byDate.get(date) ?? null;
    return {
      date,
      night,
      vsTarget: night ? durationVsTarget(night.durationMin, targets.targetMinMin, targets.targetMaxMin) : null,
      plannedVsActual: night ? plannedVsActual(night, { bedMinute: targets.bedMinute, wakeMinute: targets.wakeMinute }) : null,
    };
  });
  const nights = days.map((d) => d.night);
  return {
    from,
    to,
    days,
    stats: { nights: rows.length, avgDurationMin: averageDuration(nights).avgMin, consistency: sleepConsistency(nights) },
    targets,
  };
}
