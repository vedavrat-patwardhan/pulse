import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import {
  deletePushSubscriptionSchema,
  savePushSubscriptionSchema,
  type DeletePushSubscriptionInput,
  type SavePushSubscriptionInput,
} from "../schemas";
import { MAX_SUBSCRIPTIONS_PER_USER } from "../domain/push-endpoint";

/**
 * Upserts by endpoint. A browser endpoint belongs to one device, so if someone else signs in
 * on it, the subscription moves to them (they must not keep receiving the previous user's reminders).
 */
export async function savePushSubscription(ctx: Ctx, raw: SavePushSubscriptionInput): Promise<{ saved: true }> {
  const input = savePushSubscriptionSchema.parse(raw);
  const data = {
    userId: ctx.userId,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    userAgent: input.userAgent ?? null,
    failedCount: 0,
  };
  await db.$transaction(async (tx) => {
    await tx.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      create: { endpoint: input.endpoint, ...data },
      update: data,
    });
    // Cap devices per user: keep the newest, evict the oldest.
    const keep = await tx.pushSubscription.findMany({
      where: { userId: ctx.userId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: MAX_SUBSCRIPTIONS_PER_USER,
      select: { id: true },
    });
    await tx.pushSubscription.deleteMany({ where: { userId: ctx.userId, id: { notIn: keep.map((k) => k.id) } } });
  });
  return { saved: true };
}

export async function deletePushSubscription(ctx: Ctx, raw: DeletePushSubscriptionInput): Promise<{ removed: number }> {
  const input = deletePushSubscriptionSchema.parse(raw);
  const res = await db.pushSubscription.deleteMany({ where: { userId: ctx.userId, endpoint: input.endpoint } });
  return { removed: res.count };
}

export async function countPushSubscriptions(ctx: Ctx): Promise<number> {
  return db.pushSubscription.count({ where: { userId: ctx.userId } });
}
