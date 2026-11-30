import { uuidv7 } from "uuidv7";
import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_TEMPLATES } from "../domain/defaults";

/** Every function takes `userId` and always filters on it; soft-deleted rows are excluded. */
type Client = Prisma.TransactionClient;

const itemsInclude = {
  items: { where: { deletedAt: null }, orderBy: [{ startMinute: "asc" }, { sortOrder: "asc" }] },
} satisfies Prisma.RoutineTemplateInclude;

export type TemplateWithItems = Prisma.RoutineTemplateGetPayload<{ include: typeof itemsInclude }>;

export function listTemplatesWithItems(client: Client, userId: string): Promise<TemplateWithItems[]> {
  return client.routineTemplate.findMany({
    where: { userId, deletedAt: null },
    include: itemsInclude,
    orderBy: [{ priority: "desc" }, { name: "asc" }],
  });
}

export function findTemplateWithItems(
  client: Client,
  userId: string,
  id: string,
): Promise<TemplateWithItems | null> {
  return client.routineTemplate.findFirst({ where: { id, userId, deletedAt: null }, include: itemsInclude });
}

export function findTemplate(client: Client, userId: string, id: string) {
  return client.routineTemplate.findFirst({ where: { id, userId, deletedAt: null } });
}

export function findItem(client: Client, userId: string, id: string) {
  return client.routineItem.findFirst({ where: { id, userId, deletedAt: null } });
}

/**
 * Creates the app-default templates unless the user already has a live template.
 * Serialised per user with an advisory lock so concurrent calls can't duplicate them.
 * Returns true when it created them.
 */
export async function ensureDefaultTemplates(client: Client, userId: string): Promise<boolean> {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"routine-defaults:" + userId}))`;
  const existing = await client.routineTemplate.count({ where: { userId, deletedAt: null } });
  if (existing > 0) return false;

  for (const tpl of DEFAULT_TEMPLATES) {
    const templateId = uuidv7();
    await client.routineTemplate.create({
      data: {
        id: templateId,
        userId,
        name: tpl.name,
        recurrence: tpl.recurrence,
        priority: tpl.priority,
        items: {
          create: tpl.items.map((item, i) => ({
            id: uuidv7(),
            userId,
            title: item.title,
            category: item.category,
            startMinute: item.startMinute,
            durationMin: item.durationMin,
            isFixed: item.isFixed ?? false,
            isOptional: item.isOptional ?? false,
            description: item.description ?? null,
            links: item.links ?? undefined,
            sortOrder: i,
          })),
        },
      },
    });
  }
  return true;
}
