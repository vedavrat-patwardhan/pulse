import { uuidv7 } from "uuidv7";
import type { DailyCheckIn } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError } from "@/lib/errors";
import { addDays, fromDbDate, isLocalDate, toDbDate } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import {
  CHECKIN_SCALES,
  checkInAverage,
  recoveryScore,
  recoveryTrend,
  type CheckInScale,
  type RecoveryTrend,
} from "../domain/checkin";
import { findCheckIn, listCheckIns } from "../infrastructure/recovery-repository";
import { checkInRangeSchema, saveCheckInSchema, type CheckInRangeInput, type SaveCheckInInput } from "../schemas";

export type CheckIn = Record<CheckInScale, number | null> & {
  id: string;
  localDate: string;
  notes: string | null;
  checkedInAt: string;
  version: number;
  average: number | null;
};

function toCheckIn(row: DailyCheckIn): CheckIn {
  return {
    id: row.id,
    localDate: fromDbDate(row.localDate),
    energy: row.energy,
    mood: row.mood,
    stress: row.stress,
    soreness: row.soreness,
    fatigue: row.fatigue,
    motivation: row.motivation,
    recovery: row.recovery,
    notes: row.notes,
    checkedInAt: row.checkedInAt.toISOString(),
    version: row.version,
    average: checkInAverage(row),
  };
}

/** Upserts the check-in for `localDate` (one per day). Unanswered scales stay null, never 0. */
export async function saveCheckIn(ctx: Ctx, raw: SaveCheckInInput): Promise<CheckIn> {
  const input = saveCheckInSchema.parse(raw);
  if (input.localDate > todayIn(ctx.tz)) throw new InvalidInputError("Can't check in for a future date.");
  const scales = Object.fromEntries(CHECKIN_SCALES.map((s) => [s, input[s] ?? null])) as Record<CheckInScale, number | null>;
  if (CHECKIN_SCALES.every((s) => scales[s] === null) && !input.notes) {
    throw new InvalidInputError("Answer at least one question.");
  }
  const data = { ...scales, notes: input.notes || null, checkedInAt: new Date() };

  const row = await db.$transaction(async (tx) => {
    const existing = await findCheckIn(tx, ctx.userId, input.localDate, true);
    if (!existing) {
      return tx.dailyCheckIn.create({
        data: { id: uuidv7(), userId: ctx.userId, localDate: toDbDate(input.localDate), ...data },
      });
    }
    if (input.baseVersion !== undefined && existing.version !== input.baseVersion) {
      throw new ConflictError("DailyCheckIn", existing.id, existing.version);
    }
    const res = await tx.dailyCheckIn.updateMany({
      where: { id: existing.id, userId: ctx.userId, version: existing.version },
      data: { ...data, deletedAt: null, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("DailyCheckIn", existing.id, existing.version + 1);
    const after = await tx.dailyCheckIn.findFirstOrThrow({ where: { id: existing.id, userId: ctx.userId } });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "daily_check_in",
      entityId: existing.id,
      action: "update",
      before: existing,
      after,
      actor: "user",
    });
    return after;
  });
  return toCheckIn(row);
}

export async function getCheckIn(ctx: Ctx, localDate: string): Promise<CheckIn | null> {
  if (!isLocalDate(localDate)) throw new InvalidInputError("Invalid date.");
  const row = await findCheckIn(db, ctx.userId, localDate);
  return row ? toCheckIn(row) : null;
}

export type RecoveryRange = {
  from: string;
  to: string;
  days: Array<{ date: string; checkIn: CheckIn | null; score: number | null }>;
  trend: RecoveryTrend;
};

/** Check-ins per day (null where missing) and the 7-day rolling recovery trend. */
export async function getRecoveryRange(ctx: Ctx, raw: CheckInRangeInput): Promise<RecoveryRange> {
  const { from, to } = checkInRangeSchema.parse(raw);
  const span = (toDbDate(to).getTime() - toDbDate(from).getTime()) / 86_400_000;
  if (span < 0 || span > 400) throw new InvalidInputError("Invalid range.");
  const rows = await listCheckIns(db, ctx.userId, from, to);
  const byDate = new Map(rows.map((r) => [fromDbDate(r.localDate), r]));
  const days = Array.from({ length: span + 1 }, (_, i) => {
    const date = addDays(from, i);
    const row = byDate.get(date);
    return { date, checkIn: row ? toCheckIn(row) : null, score: row ? recoveryScore(row) : null };
  });
  return { from, to, days, trend: recoveryTrend(days.map((d) => ({ date: d.date, value: d.score }))) };
}
