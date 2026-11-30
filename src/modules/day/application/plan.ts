import { uuidv7 } from "uuidv7";
import type { DailyPlan, PlannedActivity, Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { NotFoundError } from "@/lib/errors";
import { addDays, fromDbDate, localDateSchema, toDbDate } from "@/lib/local-date";
import { instantToLocalMinute, todayIn } from "@/lib/time";
import { resolveTemplate } from "@/modules/routine/domain/recurrence";
import {
  findTemplateWithItems,
  listTemplatesWithItems,
  type TemplateWithItems,
} from "@/modules/routine/infrastructure/routine-repository";
import { detectDrift } from "../domain/shift";
import { summarizeDay } from "../domain/summary";
import { findPlanByDate, listActivities } from "../infrastructure/day-repository";
import {
  applyTemplateToDaySchema,
  type ApplyTemplateToDayInput,
} from "../schemas";

type Tx = Prisma.TransactionClient;

export type PlanTemplateRef = { id: string; name: string } | null;
export type PlanResult = { plan: DailyPlan; created: boolean; template: PlanTemplateRef };

const activityKey = (a: { title: string; category: string; plannedStartMinute: number }) =>
  `${a.title.trim().toLowerCase()}|${a.category}|${a.plannedStartMinute}`;

function activityRows(planId: string, userId: string, template: TemplateWithItems, skipItemIds?: Set<string>) {
  return template.items
    .filter((i) => !skipItemIds?.has(i.id))
    .map((item, index) => ({
      id: uuidv7(),
      userId,
      dailyPlanId: planId,
      routineItemId: item.id,
      title: item.title,
      category: item.category,
      plannedStartMinute: item.startMinute,
      plannedEndMinute: item.startMinute + item.durationMin,
      isFixed: item.isFixed,
      isOptional: item.isOptional,
      sortOrder: index,
      description: item.description,
    }));
}

/**
 * Finds the plan for a date or creates it (plus activities from the resolved template).
 * Race-safe: the plan insert is ON CONFLICT DO NOTHING on (userId, localDate). Only the
 * transaction that actually inserted the plan generates its activities; a concurrent loser
 * waits on the unique index, then reads the winner's committed plan.
 */
/**
 * A plan created before any template existed (e.g. a page rendered during sign-up, before
 * onboarding created the default templates) stays empty forever otherwise. If the plan has
 * never had an activity (not even a deleted one) and has no source template, fill it from the
 * template that resolves now. The conditional update makes concurrent backfills insert once.
 */
async function backfillEmptyPlan(
  tx: Tx,
  userId: string,
  localDate: string,
  existing: { id: string; sourceTemplateId: string | null },
): Promise<PlanResult | null> {
  if (existing.sourceTemplateId !== null) return null;
  const everHadActivity = await tx.plannedActivity.count({ where: { userId, dailyPlanId: existing.id } });
  if (everHadActivity > 0) return null;

  const template = resolveTemplate(await listTemplatesWithItems(tx, userId), localDate);
  if (!template) return null;

  const claimed = await tx.dailyPlan.updateMany({
    where: { id: existing.id, userId, sourceTemplateId: null },
    data: { sourceTemplateId: template.id, version: { increment: 1 } },
  });
  if (claimed.count === 1) {
    await tx.plannedActivity.createMany({ data: activityRows(existing.id, userId, template) });
  }
  const plan = await tx.dailyPlan.findFirstOrThrow({ where: { id: existing.id, userId } });
  return { plan, created: false, template: { id: template.id, name: template.name } };
}

export async function ensurePlan(tx: Tx, userId: string, localDate: string): Promise<PlanResult> {
  const existing = await findPlanByDate(tx, userId, localDate);
  if (existing) {
    const filled = await backfillEmptyPlan(tx, userId, localDate, existing);
    if (filled) return filled;
    return { plan: existing, created: false, template: await templateRef(tx, userId, existing) };
  }

  const templates = await listTemplatesWithItems(tx, userId);
  const template = resolveTemplate(templates, localDate);

  const planId = uuidv7();
  const inserted = await tx.dailyPlan.createMany({
    data: [{ id: planId, userId, localDate: toDbDate(localDate), sourceTemplateId: template?.id ?? null }],
    skipDuplicates: true,
  });

  if (inserted.count === 0) {
    const winner = await findPlanByDate(tx, userId, localDate);
    if (!winner) throw new NotFoundError("DailyPlan");
    return { plan: winner, created: false, template: await templateRef(tx, userId, winner) };
  }

  if (template) {
    await tx.plannedActivity.createMany({ data: activityRows(planId, userId, template) });
  }
  const plan = await tx.dailyPlan.findFirstOrThrow({ where: { id: planId, userId } });
  return { plan, created: true, template: template ? { id: template.id, name: template.name } : null };
}

async function templateRef(tx: Tx, userId: string, plan: DailyPlan): Promise<PlanTemplateRef> {
  if (!plan.sourceTemplateId) return null;
  const t = await tx.routineTemplate.findFirst({
    where: { id: plan.sourceTemplateId, userId },
    select: { id: true, name: true },
  });
  return t;
}

/** Idempotent under concurrency. An empty plan is still created when no template matches (`template: null`). */
export async function getOrCreateDailyPlan(ctx: Ctx, localDate: string): Promise<PlanResult> {
  const date = localDateSchema.parse(localDate);
  return db.$transaction((tx) => ensurePlan(tx, ctx.userId, date));
}

export async function getDay(ctx: Ctx, localDate: string) {
  const date = localDateSchema.parse(localDate);
  const { plan, template } = await getOrCreateDailyPlan(ctx, date);
  const activities = await listActivities(db, ctx.userId, plan.id);

  const now = new Date();
  const nowMinute = instantToLocalMinute(now, date, ctx.tz);
  const isToday = todayIn(ctx.tz, now) === date;
  return {
    plan,
    template,
    activities,
    summary: summarizeDay(activities, nowMinute),
    /** Minutes behind plan; always 0 for days other than today. */
    drift: isToday ? detectDrift({ activities, nowMinute }) : 0,
    nowMinute,
    isToday,
  };
}

/**
 * Replaces only the day's upcoming activities that have no actuals (soft-deleted) with the
 * template's items. Started, completed and skipped activities are kept, and a template item
 * that a kept activity already covers is not inserted twice.
 */
export async function applyTemplateToDay(ctx: Ctx, rawInput: ApplyTemplateToDayInput) {
  const { localDate, templateId } = applyTemplateToDaySchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const template = await findTemplateWithItems(tx, ctx.userId, templateId);
    if (!template) throw new NotFoundError("RoutineTemplate");
    const { plan } = await ensurePlan(tx, ctx.userId, localDate);

    const current = await tx.plannedActivity.findMany({
      where: { userId: ctx.userId, dailyPlanId: plan.id, deletedAt: null },
    });
    const replaceable = current.filter(
      (a) => a.status === "upcoming" && a.actualStartAt === null && a.actualEndAt === null,
    );
    const kept = current.filter((a) => !replaceable.includes(a));

    if (replaceable.length > 0) {
      await tx.plannedActivity.updateMany({
        where: { userId: ctx.userId, id: { in: replaceable.map((a) => a.id) } },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });
    }

    // Don't re-insert an item a kept activity already covers: same routine item, or the same
    // title/category/start (for example "Wake up" shared by every default template).
    const keptItemIds = new Set(kept.map((a) => a.routineItemId).filter((id): id is string => id !== null));
    const keptKeys = new Set(kept.map(activityKey));
    for (const item of template.items) {
      if (keptKeys.has(activityKey({ title: item.title, category: item.category, plannedStartMinute: item.startMinute }))) {
        keptItemIds.add(item.id);
      }
    }
    const rows = activityRows(plan.id, ctx.userId, template, keptItemIds);
    if (rows.length > 0) await tx.plannedActivity.createMany({ data: rows });

    await tx.dailyPlan.updateMany({
      where: { id: plan.id, userId: ctx.userId },
      data: { sourceTemplateId: template.id, version: { increment: 1 } },
    });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "daily_plan",
      entityId: plan.id,
      action: "update",
      before: {
        sourceTemplateId: plan.sourceTemplateId,
        replaced: replaceable.map((a) => ({ id: a.id, title: a.title, start: a.plannedStartMinute })),
      },
      after: { sourceTemplateId: template.id, added: rows.length },
      actor: "user",
    });

    return {
      planId: plan.id,
      templateId: template.id,
      removed: replaceable.length,
      added: rows.length,
      kept: kept.length,
    };
  }, { timeout: 20_000, maxWait: 10_000 });
}

export type WeekActivity = Pick<
  PlannedActivity,
  | "id"
  | "title"
  | "category"
  | "plannedStartMinute"
  | "plannedEndMinute"
  | "isFixed"
  | "isOptional"
  | "sortOrder"
  | "status"
  | "rescheduledCount"
> & {
  /** null for preview items, which are not stored yet. */
  version: number | null;
  /** True when the item comes from the template of a day that has no plan yet. */
  preview: boolean;
};

export type WeekDay = {
  localDate: string;
  plan: DailyPlan | null;
  resolvedTemplateName: string | null;
  activities: WeekActivity[];
};

/** Seven days from `weekStartLocalDate`. Never creates plans: unplanned days show template preview items. */
export async function getWeek(ctx: Ctx, weekStartLocalDate: string): Promise<WeekDay[]> {
  const start = localDateSchema.parse(weekStartLocalDate);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(start, i));

  const [plans, templates] = await Promise.all([
    db.dailyPlan.findMany({
      where: { userId: ctx.userId, localDate: { gte: toDbDate(dates[0]), lte: toDbDate(dates[6]) } },
      include: {
        activities: {
          where: { deletedAt: null },
          orderBy: [{ plannedStartMinute: "asc" }, { sortOrder: "asc" }],
        },
      },
    }),
    listTemplatesWithItems(db, ctx.userId),
  ]);

  const sourceIds = [...new Set(plans.map((p) => p.sourceTemplateId).filter((id): id is string => id !== null))];
  const sources =
    sourceIds.length > 0
      ? await db.routineTemplate.findMany({
          where: { userId: ctx.userId, id: { in: sourceIds } },
          select: { id: true, name: true },
        })
      : [];
  const sourceNames = new Map(sources.map((s) => [s.id, s.name]));
  const planByDate = new Map(plans.map((p) => [fromDbDate(p.localDate), p]));

  return dates.map((localDate): WeekDay => {
    const found = planByDate.get(localDate);
    if (found) {
      const { activities, ...plan } = found;
      return {
        localDate,
        plan,
        resolvedTemplateName: plan.sourceTemplateId ? (sourceNames.get(plan.sourceTemplateId) ?? null) : null,
        activities: activities.map((a) => ({
          id: a.id,
          title: a.title,
          category: a.category,
          plannedStartMinute: a.plannedStartMinute,
          plannedEndMinute: a.plannedEndMinute,
          isFixed: a.isFixed,
          isOptional: a.isOptional,
          sortOrder: a.sortOrder,
          status: a.status,
          rescheduledCount: a.rescheduledCount,
          version: a.version,
          preview: false,
        })),
      };
    }
    const template = resolveTemplate(templates, localDate);
    return {
      localDate,
      plan: null,
      resolvedTemplateName: template?.name ?? null,
      activities: (template?.items ?? []).map((item, index) => ({
        id: `preview:${localDate}:${item.id}`,
        title: item.title,
        category: item.category,
        plannedStartMinute: item.startMinute,
        plannedEndMinute: item.startMinute + item.durationMin,
        isFixed: item.isFixed,
        isOptional: item.isOptional,
        sortOrder: index,
        status: "upcoming" as const,
        rescheduledCount: 0,
        version: null,
        preview: true,
      })),
    };
  });
}
