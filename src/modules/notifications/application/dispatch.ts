import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { MAX_SUBSCRIPTION_FAILURES } from "../domain/push-endpoint";
import type { ReminderNotification } from "../domain/types";
import { sendPush } from "../infrastructure/web-push-sender";

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

/**
 * Sends to every device of a user and records the outcome per device. A 404/410 means the
 * device unsubscribed: remove it (with an audit row). Never throws.
 */
export async function pushToSubscriptions(
  userId: string,
  subs: readonly Sub[],
  n: Pick<ReminderNotification, "title" | "body" | "tag" | "url">,
): Promise<{ sent: number; failed: number; removed: number }> {
  let sent = 0;
  let failed = 0;
  let removed = 0;
  for (const sub of subs) {
    const outcome = await sendPush(sub, n);
    try {
      if (outcome.ok) {
        sent++;
        await db.pushSubscription.updateMany({ where: { id: sub.id, userId }, data: { lastSuccessAt: new Date(), failedCount: 0 } });
      } else if (outcome.gone) {
        removed++;
        await db.$transaction(async (tx) => {
          const res = await tx.pushSubscription.deleteMany({ where: { id: sub.id, userId } });
          if (res.count > 0) {
            await writeAudit(tx, { userId, entity: "push_subscription", entityId: sub.id, action: "delete", before: { status: outcome.status }, actor: "system" });
          }
        });
      } else {
        failed++;
        await db.pushSubscription.updateMany({ where: { id: sub.id, userId }, data: { failedCount: { increment: 1 } } });
        // A device that keeps failing is dead weight: drop it (it re-subscribes when the app next opens).
        await db.pushSubscription.deleteMany({ where: { id: sub.id, userId, failedCount: { gte: MAX_SUBSCRIPTION_FAILURES } } });
      }
    } catch (err) {
      console.error("[reminders] could not record push outcome", err instanceof Error ? err.name : "error");
    }
  }
  return { sent, failed, removed };
}
