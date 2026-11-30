import { uuidv7 } from "uuidv7";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import {
  ensureDefaultTemplates,
  findItem,
  findTemplate,
  findTemplateWithItems,
  listTemplatesWithItems,
} from "../infrastructure/routine-repository";
import {
  createTemplateSchema,
  deleteRoutineItemSchema,
  deleteTemplateSchema,
  duplicateTemplateSchema,
  reorderRoutineItemsSchema,
  updateTemplateSchema,
  upsertRoutineItemSchema,
  type CreateTemplateInput,
  type DeleteRoutineItemInput,
  type DeleteTemplateInput,
  type DuplicateTemplateInput,
  type ReorderRoutineItemsInput,
  type UpdateTemplateInput,
  type UpsertRoutineItemInput,
} from "../schemas";

export function listTemplates(ctx: Ctx) {
  return listTemplatesWithItems(db, ctx.userId);
}

/** Template with its items sorted by startMinute, sortOrder. */
export async function getTemplate(ctx: Ctx, id: string) {
  const tpl = await findTemplateWithItems(db, ctx.userId, id);
  if (!tpl) throw new NotFoundError("RoutineTemplate");
  return tpl;
}

export async function createTemplate(ctx: Ctx, rawInput: CreateTemplateInput) {
  const input = createTemplateSchema.parse(rawInput);
  return db.routineTemplate.create({
    data: { id: uuidv7(), userId: ctx.userId, ...input },
  });
}

export async function updateTemplate(ctx: Ctx, rawInput: UpdateTemplateInput) {
  const { id, baseVersion, patch } = updateTemplateSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await findTemplate(tx, ctx.userId, id);
    if (!before) throw new NotFoundError("RoutineTemplate");
    if (before.version !== baseVersion) throw new ConflictError("RoutineTemplate", id, before.version);

    const res = await tx.routineTemplate.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { ...patch, version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("RoutineTemplate", id, before.version + 1);
    const after = await tx.routineTemplate.findUniqueOrThrow({ where: { id } });
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "routine_template",
      entityId: id,
      action: "update",
      before,
      after,
      actor: "user",
    });
    return after;
  });
}

export async function deleteTemplate(ctx: Ctx, rawInput: DeleteTemplateInput) {
  const { id, baseVersion } = deleteTemplateSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await findTemplate(tx, ctx.userId, id);
    if (!before) throw new NotFoundError("RoutineTemplate");
    if (before.version !== baseVersion) throw new ConflictError("RoutineTemplate", id, before.version);
    const res = await tx.routineTemplate.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("RoutineTemplate", id, before.version + 1);
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "routine_template",
      entityId: id,
      action: "delete",
      before,
      actor: "user",
    });
    return { id };
  });
}

/** Copies a template and its items. The copy starts inactive so it can't silently outrank the original. */
export async function duplicateTemplate(ctx: Ctx, rawInput: DuplicateTemplateInput) {
  const { id, name } = duplicateTemplateSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const source = await findTemplateWithItems(tx, ctx.userId, id);
    if (!source) throw new NotFoundError("RoutineTemplate");
    const copyId = uuidv7();
    await tx.routineTemplate.create({
      data: {
        id: copyId,
        userId: ctx.userId,
        name: name ?? `${source.name} (copy)`.slice(0, 80),
        recurrence: source.recurrence as Prisma.InputJsonValue,
        priority: source.priority,
        active: false,
        items: {
          create: source.items.map((item) => ({
            id: uuidv7(),
            userId: ctx.userId,
            title: item.title,
            category: item.category,
            startMinute: item.startMinute,
            durationMin: item.durationMin,
            isFixed: item.isFixed,
            isOptional: item.isOptional,
            sortOrder: item.sortOrder,
            description: item.description,
            links: (item.links as Prisma.InputJsonValue | null) ?? undefined,
          })),
        },
      },
    });
    return tx.routineTemplate.findUniqueOrThrow({
      where: { id: copyId },
      include: { items: { where: { deletedAt: null }, orderBy: [{ startMinute: "asc" }, { sortOrder: "asc" }] } },
    });
  });
}

/** Creates the item when `item.id` is absent, otherwise updates it (guarded by `item.baseVersion`). */
export async function upsertRoutineItem(ctx: Ctx, rawInput: UpsertRoutineItemInput) {
  const { templateId, item } = upsertRoutineItemSchema.parse(rawInput);
  const { id, baseVersion, sortOrder, links, ...fields } = item;
  const linksValue = links === null ? undefined : (links as Prisma.InputJsonValue | undefined);

  return db.$transaction(async (tx) => {
    const template = await findTemplate(tx, ctx.userId, templateId);
    if (!template) throw new NotFoundError("RoutineTemplate");

    if (!id) {
      const last = await tx.routineItem.aggregate({
        where: { userId: ctx.userId, templateId, deletedAt: null },
        _max: { sortOrder: true },
      });
      return tx.routineItem.create({
        data: {
          id: uuidv7(),
          userId: ctx.userId,
          templateId,
          ...fields,
          links: linksValue,
          sortOrder: sortOrder ?? (last._max.sortOrder ?? -1) + 1,
        },
      });
    }

    const before = await findItem(tx, ctx.userId, id);
    if (!before || before.templateId !== templateId) throw new NotFoundError("RoutineItem");
    if (before.version !== baseVersion) throw new ConflictError("RoutineItem", id, before.version);
    const res = await tx.routineItem.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: {
        ...fields,
        links: links === null ? Prisma.DbNull : linksValue,
        ...(sortOrder !== undefined ? { sortOrder } : {}),
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new ConflictError("RoutineItem", id, before.version + 1);
    return tx.routineItem.findUniqueOrThrow({ where: { id } });
  });
}

export async function deleteRoutineItem(ctx: Ctx, rawInput: DeleteRoutineItemInput) {
  const { id, baseVersion } = deleteRoutineItemSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const before = await findItem(tx, ctx.userId, id);
    if (!before) throw new NotFoundError("RoutineItem");
    if (before.version !== baseVersion) throw new ConflictError("RoutineItem", id, before.version);
    const res = await tx.routineItem.updateMany({
      where: { id, userId: ctx.userId, version: baseVersion, deletedAt: null },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    if (res.count === 0) throw new ConflictError("RoutineItem", id, before.version + 1);
    await writeAudit(tx, {
      userId: ctx.userId,
      entity: "routine_item",
      entityId: id,
      action: "delete",
      before,
      actor: "user",
    });
    return { id };
  });
}

/** `orderedIds` must be exactly the template's live items. Sets sortOrder = index. */
export async function reorderRoutineItems(ctx: Ctx, rawInput: ReorderRoutineItemsInput) {
  const { templateId, orderedIds } = reorderRoutineItemsSchema.parse(rawInput);
  return db.$transaction(async (tx) => {
    const template = await findTemplate(tx, ctx.userId, templateId);
    if (!template) throw new NotFoundError("RoutineTemplate");
    const items = await tx.routineItem.findMany({
      where: { userId: ctx.userId, templateId, deletedAt: null },
      select: { id: true },
    });
    const have = new Set(items.map((i) => i.id));
    if (orderedIds.length !== have.size || new Set(orderedIds).size !== have.size || !orderedIds.every((i) => have.has(i))) {
      throw new InvalidInputError("orderedIds must list every item of the template exactly once.");
    }
    for (const [index, id] of orderedIds.entries()) {
      await tx.routineItem.updateMany({
        where: { id, userId: ctx.userId },
        data: { sortOrder: index, version: { increment: 1 } },
      });
    }
    return { templateId, orderedIds };
  });
}

/** Idempotent: does nothing when the user already has a live template. */
export async function createDefaultTemplates(ctx: Ctx): Promise<{ created: boolean }> {
  const created = await db.$transaction((tx) => ensureDefaultTemplates(tx, ctx.userId));
  return { created };
}
