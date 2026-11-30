import { uuidv7 } from "uuidv7";
import { db } from "@/lib/db";
import type { Ctx } from "@/lib/context";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { toDbDate, fromDbDate } from "@/lib/local-date";
import { routineItemFieldsSchema } from "@/modules/routine/schemas";
import type { RoutineCategory } from "@/modules/routine/domain/categories";
import { toHHMM } from "../domain/hhmm";
import { itemLabel, matchesItem, type ItemMatcher } from "../domain/routine-match";
import { deleteAfterCreate, groupBy, restoreAfterDelete, undoPayload, type UndoOp, type UndoPayload } from "../domain/undo";
import { auditBatch, recordAction } from "./action-log";

// Bulk routine edits for Tempo. One transaction per call (the remote DB is slow, so rows are updated in
// groups, not one by one). Every query filters by userId. Only activities that are still "not started"
// are touched: status upcoming, no actual start, no logged meal, no training session.

const TX_OPTS = { timeout: 20_000, maxWait: 10_000 };
const MAX_ACTIVITIES = 500;

/** Activities of this user from `today` on that have not been started or logged. */
const upcomingActivityWhere = (userId: string, itemIds: string[], today: string) => ({
  userId,
  routineItemId: { in: itemIds },
  deletedAt: null,
  status: "upcoming" as const,
  actualStartAt: null,
  mealId: null,
  trainingSessionId: null,
  dailyPlan: { userId, localDate: { gte: toDbDate(today) } },
});

const itemsOf = (templateIds: string[], userId: string) => ({ userId, deletedAt: null, templateId: { in: templateIds } });

/** Soft-deletes rows version-checked, one call per group that shares a version. Throws when a row changed meanwhile. */
async function softDeleteGroups(
  remove: (ids: string[], version: number) => Promise<{ count: number }>,
  rows: ReadonlyArray<{ id: string; version: number }>,
  what: string,
): Promise<void> {
  for (const group of groupBy(rows, (r) => String(r.version))) {
    const res = await remove(group.map((r) => r.id), group[0]!.version);
    if (res.count !== group.length) throw new InvalidInputError(`Some ${what} changed while I was working. Please try again.`);
  }
}

export type RemoveResult = {
  removedItems: Array<{ id: string; label: string; template: string }>;
  templates: number;
  activities: number;
  days: number;
  summary: string;
  actionId: string | null;
};

function labelsOf(items: ReadonlyArray<{ title: string; startMinute: number }>): string {
  const labels = [...new Set(items.map(itemLabel))];
  return labels.length <= 2 ? labels.join(" and ") : `${labels[0]} and ${labels.length - 1} others`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export async function removeRoutineItems(
  ctx: Ctx,
  p: { matcher: ItemMatcher; templateId?: string; conversationId: string; today: string; now?: Date },
): Promise<RemoveResult> {
  const now = p.now ?? new Date();
  return db.$transaction(async (tx) => {
    const templates = await tx.routineTemplate.findMany({
      where: { userId: ctx.userId, deletedAt: null, ...(p.templateId ? { id: p.templateId } : {}) },
      select: { id: true, name: true },
    });
    if (p.templateId && templates.length === 0) throw new NotFoundError("RoutineTemplate");
    const nameOf = new Map(templates.map((t) => [t.id, t.name]));
    const candidates = await tx.routineItem.findMany({ where: itemsOf([...nameOf.keys()], ctx.userId) });
    const matched = candidates.filter((i) => matchesItem(i, p.matcher));
    if (matched.length === 0) {
      return { removedItems: [], templates: 0, activities: 0, days: 0, summary: "Nothing matched, so nothing was removed.", actionId: null };
    }

    const itemIds = matched.map((i) => i.id);
    const activities = await tx.plannedActivity.findMany({
      where: upcomingActivityWhere(ctx.userId, itemIds, p.today),
      select: { id: true, version: true, dailyPlan: { select: { localDate: true } } },
      take: MAX_ACTIVITIES,
    });

    const gone = { deletedAt: now, version: { increment: 1 } };
    await softDeleteGroups(
      (ids, version) => tx.routineItem.updateMany({ where: { id: { in: ids }, userId: ctx.userId, version, deletedAt: null }, data: gone }),
      matched,
      "routine items",
    );
    await softDeleteGroups(
      (ids, version) => tx.plannedActivity.updateMany({ where: { id: { in: ids }, userId: ctx.userId, version, deletedAt: null }, data: gone }),
      activities,
      "activities",
    );

    const days = new Set(activities.map((a) => fromDbDate(a.dailyPlan.localDate))).size;
    const templateCount = new Set(matched.map((i) => i.templateId)).size;
    const summary =
      `Removed ${labelsOf(matched)} from ${plural(templateCount, "routine")}` +
      (activities.length > 0 ? ` and ${plural(days, "upcoming day")}` : "");

    const ops = [restoreAfterDelete("routine_item", matched), restoreAfterDelete("planned_activity", activities)].filter(
      (o): o is UndoOp => o !== null,
    );
    const undo: UndoPayload = undoPayload(...ops);
    const actionId = await recordAction(tx, { userId: ctx.userId, conversationId: p.conversationId, tool: "remove_routine_items", summary, undo });
    await auditBatch(tx, { userId: ctx.userId, entity: "routine_item", ids: itemIds, action: "delete", actionId });
    await auditBatch(tx, { userId: ctx.userId, entity: "planned_activity", ids: activities.map((a) => a.id), action: "delete", actionId });

    return {
      removedItems: matched.map((i) => ({ id: i.id, label: itemLabel(i), template: nameOf.get(i.templateId) ?? "" })),
      templates: templateCount,
      activities: activities.length,
      days,
      summary,
      actionId,
    };
  }, TX_OPTS);
}

export type UpdateChanges = { startMinute?: number; endMinute?: number; durationMin?: number; title?: string };
export type UpdateResult = {
  items: Array<{ id: string; title: string; start: string; durationMin: number; template: string }>;
  templates: number;
  activities: number;
  days: number;
  summary: string;
  actionId: string | null;
};

export async function updateRoutineItems(
  ctx: Ctx,
  p: { itemIds: string[]; changes: UpdateChanges; applyToUpcoming: boolean; conversationId: string; today: string },
): Promise<UpdateResult> {
  const { changes } = p;
  if (changes.startMinute === undefined && changes.endMinute === undefined && changes.durationMin === undefined && changes.title === undefined) {
    throw new InvalidInputError("Nothing to change: give a new start, end, duration or title.");
  }
  if (changes.endMinute !== undefined && changes.durationMin !== undefined) {
    throw new InvalidInputError("Give either an end time or a duration, not both.");
  }
  return db.$transaction(async (tx) => {
    const items = await tx.routineItem.findMany({
      where: { id: { in: p.itemIds }, userId: ctx.userId, deletedAt: null, template: { userId: ctx.userId, deletedAt: null } },
      include: { template: { select: { name: true } } },
    });
    if (items.length === 0) throw new NotFoundError("RoutineItem");

    type Plan = { item: (typeof items)[number]; title: string; startMinute: number; durationMin: number };
    const plans: Plan[] = [];
    for (const item of items) {
      const startMinute = changes.startMinute ?? item.startMinute;
      let durationMin = changes.durationMin ?? item.durationMin;
      if (changes.endMinute !== undefined) durationMin = changes.endMinute - startMinute;
      const title = changes.title ?? item.title;
      const fields = routineItemFieldsSchema.safeParse({ title, category: item.category, startMinute, durationMin });
      if (!fields.success) throw new InvalidInputError(`${itemLabel(item)}: ${fields.error.issues[0]?.message ?? "invalid change"}`);
      if (title === item.title && startMinute === item.startMinute && durationMin === item.durationMin) continue;
      plans.push({ item, title: fields.data.title, startMinute, durationMin });
    }
    if (plans.length === 0) {
      return { items: [], templates: 0, activities: 0, days: 0, summary: "Those items already have that time, so nothing changed.", actionId: null };
    }

    // Routine items: one updateMany per group that shares a version and the same new values.
    for (const group of groupBy(plans, (x) => `${x.item.version}|${x.title}|${x.startMinute}|${x.durationMin}`)) {
      const first = group[0]!;
      const res = await tx.routineItem.updateMany({
        where: { id: { in: group.map((g) => g.item.id) }, userId: ctx.userId, version: first.item.version, deletedAt: null },
        data: { title: first.title, startMinute: first.startMinute, durationMin: first.durationMin, version: { increment: 1 } },
      });
      if (res.count !== group.length) throw new InvalidInputError("A routine item changed while I was working. Please try again.");
    }

    // Not-yet-started activities of today and future plans follow the new values.
    const activityRows: Array<{ id: string; version: number; title: string; start: number; end: number; nextTitle: string; nextStart: number; nextEnd: number; date: string }> = [];
    if (p.applyToUpcoming) {
      const byItem = new Map(plans.map((x) => [x.item.id, x]));
      const rows = await tx.plannedActivity.findMany({
        where: upcomingActivityWhere(ctx.userId, [...byItem.keys()], p.today),
        select: { id: true, version: true, title: true, plannedStartMinute: true, plannedEndMinute: true, routineItemId: true, dailyPlan: { select: { localDate: true } } },
        take: MAX_ACTIVITIES,
      });
      for (const a of rows) {
        const plan = byItem.get(a.routineItemId ?? "");
        if (!plan) continue;
        const length = a.plannedEndMinute - a.plannedStartMinute;
        const nextStart = changes.startMinute !== undefined ? plan.startMinute : a.plannedStartMinute;
        const nextEnd =
          changes.endMinute !== undefined || changes.durationMin !== undefined ? nextStart + plan.durationMin : nextStart + length;
        const nextTitle = changes.title !== undefined ? plan.title : a.title;
        if (nextTitle === a.title && nextStart === a.plannedStartMinute && nextEnd === a.plannedEndMinute) continue;
        activityRows.push({
          id: a.id, version: a.version, title: a.title, start: a.plannedStartMinute, end: a.plannedEndMinute,
          nextTitle, nextStart, nextEnd, date: fromDbDate(a.dailyPlan.localDate),
        });
      }
      for (const group of groupBy(activityRows, (r) => `${r.version}|${r.nextTitle}|${r.nextStart}|${r.nextEnd}`)) {
        const first = group[0]!;
        const res = await tx.plannedActivity.updateMany({
          where: { id: { in: group.map((g) => g.id) }, userId: ctx.userId, version: first.version, deletedAt: null, status: "upcoming" },
          data: { title: first.nextTitle, plannedStartMinute: first.nextStart, plannedEndMinute: first.nextEnd, version: { increment: 1 } },
        });
        if (res.count !== group.length) throw new InvalidInputError("An activity changed while I was working. Please try again.");
      }
    }

    const days = new Set(activityRows.map((r) => r.date)).size;
    const templateCount = new Set(plans.map((x) => x.item.templateId)).size;
    const names = [...new Set(plans.map((x) => x.item.title))];
    const what = names.length <= 2 ? names.join(" and ") : `${names[0]} and ${names.length - 1} others`;
    const first = plans[0]!;
    const parts = [
      changes.startMinute !== undefined ? `now starts at ${toHHMM(first.startMinute)}` : null,
      changes.endMinute !== undefined || changes.durationMin !== undefined ? `now lasts ${first.durationMin} min` : null,
      changes.title !== undefined ? `renamed to ${first.title}` : null,
    ].filter(Boolean);
    const summary =
      `${what} ${parts.join(", ")} in ${plural(templateCount, "routine")}` +
      (activityRows.length > 0 ? ` and ${plural(days, "upcoming day")}` : "");

    const undo = undoPayload(
      {
        op: "revert_item",
        rows: plans.map((x) => ({
          id: x.item.id,
          version: x.item.version + 1,
          before: { title: x.item.title, startMinute: x.item.startMinute, durationMin: x.item.durationMin },
        })),
      },
      ...(activityRows.length > 0
        ? [
            {
              op: "revert_activity" as const,
              rows: activityRows.map((r) => ({
                id: r.id,
                version: r.version + 1,
                before: { title: r.title, plannedStartMinute: r.start, plannedEndMinute: r.end },
              })),
            },
          ]
        : []),
    );
    const actionId = await recordAction(tx, { userId: ctx.userId, conversationId: p.conversationId, tool: "update_routine_item", summary, undo });
    await auditBatch(tx, { userId: ctx.userId, entity: "routine_item", ids: plans.map((x) => x.item.id), action: "update", actionId });
    await auditBatch(tx, { userId: ctx.userId, entity: "planned_activity", ids: activityRows.map((r) => r.id), action: "update", actionId });

    return {
      items: plans.map((x) => ({ id: x.item.id, title: x.title, start: toHHMM(x.startMinute), durationMin: x.durationMin, template: x.item.template.name })),
      templates: templateCount,
      activities: activityRows.length,
      days,
      summary,
      actionId,
    };
  }, TX_OPTS);
}

export type AddResult = {
  templates: Array<{ id: string; name: string; added: boolean }>;
  activities: number;
  days: number;
  summary: string;
  actionId: string | null;
};

export async function addRoutineItem(
  ctx: Ctx,
  p: {
    title: string;
    category: RoutineCategory;
    startMinute: number;
    durationMin: number;
    isOptional: boolean;
    templateId?: string;
    applyToUpcoming: boolean;
    conversationId: string;
    today: string;
  },
): Promise<AddResult> {
  const fields = routineItemFieldsSchema.safeParse({
    title: p.title, category: p.category, startMinute: p.startMinute, durationMin: p.durationMin, isOptional: p.isOptional,
  });
  if (!fields.success) throw new InvalidInputError(fields.error.issues[0]?.message ?? "Invalid routine item.");
  const data = fields.data;

  return db.$transaction(async (tx) => {
    const templates = await tx.routineTemplate.findMany({
      where: { userId: ctx.userId, deletedAt: null, ...(p.templateId ? { id: p.templateId } : { active: true }) },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    if (templates.length === 0) throw new NotFoundError("RoutineTemplate");

    const existing = await tx.routineItem.findMany({
      where: { ...itemsOf(templates.map((t) => t.id), ctx.userId), startMinute: data.startMinute },
      select: { templateId: true, title: true },
    });
    const has = new Set(existing.filter((e) => e.title.trim().toLowerCase() === data.title.toLowerCase()).map((e) => e.templateId));
    const toAdd = templates.filter((t) => !has.has(t.id));

    const maxSort = await tx.routineItem.groupBy({ by: ["templateId"], where: itemsOf(toAdd.map((t) => t.id), ctx.userId), _max: { sortOrder: true } });
    const sortOf = new Map(maxSort.map((m) => [m.templateId, (m._max.sortOrder ?? -1) + 1]));
    const created = toAdd.map((t) => ({ id: uuidv7(), templateId: t.id, sortOrder: sortOf.get(t.id) ?? 0 }));
    if (created.length > 0) {
      await tx.routineItem.createMany({
        data: created.map((c) => ({
          id: c.id, userId: ctx.userId, templateId: c.templateId, title: data.title, category: data.category,
          startMinute: data.startMinute, durationMin: data.durationMin, isOptional: data.isOptional, sortOrder: c.sortOrder,
        })),
      });
    }

    // Existing plans that were built from these templates get the new activity too.
    const newActivities: Array<{ id: string; planId: string; date: string; itemId: string; sortOrder: number }> = [];
    if (p.applyToUpcoming && created.length > 0) {
      const plans = await tx.dailyPlan.findMany({
        where: { userId: ctx.userId, sourceTemplateId: { in: created.map((c) => c.templateId) }, localDate: { gte: toDbDate(p.today) } },
        select: { id: true, localDate: true, sourceTemplateId: true },
        take: MAX_ACTIVITIES,
      });
      const byTemplate = new Map(created.map((c) => [c.templateId, c]));
      for (const plan of plans) {
        const c = byTemplate.get(plan.sourceTemplateId ?? "");
        if (c) newActivities.push({ id: uuidv7(), planId: plan.id, date: fromDbDate(plan.localDate), itemId: c.id, sortOrder: c.sortOrder });
      }
      if (newActivities.length > 0) {
        await tx.plannedActivity.createMany({
          data: newActivities.map((a) => ({
            id: a.id, userId: ctx.userId, dailyPlanId: a.planId, routineItemId: a.itemId, title: data.title, category: data.category,
            plannedStartMinute: data.startMinute, plannedEndMinute: data.startMinute + data.durationMin,
            isOptional: data.isOptional, sortOrder: a.sortOrder,
          })),
        });
      }
    }

    const days = new Set(newActivities.map((a) => a.date)).size;
    const label = `${data.title} (${toHHMM(data.startMinute)})`;
    const summary =
      created.length === 0
        ? `${label} was already in ${templates.length === 1 ? "that routine" : "every routine"}, so nothing was added.`
        : `Added ${label} to ${plural(created.length, "routine")}` + (newActivities.length > 0 ? ` and ${plural(days, "upcoming day")}` : "");

    let actionId: string | null = null;
    if (created.length > 0) {
      const undo = undoPayload(
        ...[
          deleteAfterCreate("routine_item", created.map((c) => ({ id: c.id, version: 1 }))),
          deleteAfterCreate("planned_activity", newActivities.map((a) => ({ id: a.id, version: 1 }))),
        ].filter((o): o is UndoOp => o !== null),
      );
      actionId = await recordAction(tx, { userId: ctx.userId, conversationId: p.conversationId, tool: "add_routine_item", summary, undo });
      await auditBatch(tx, { userId: ctx.userId, entity: "routine_item", ids: created.map((c) => c.id), action: "create", actionId });
    }
    return {
      templates: templates.map((t) => ({ id: t.id, name: t.name, added: !has.has(t.id) })),
      activities: newActivities.length,
      days,
      summary,
      actionId,
    };
  }, TX_OPTS);
}
