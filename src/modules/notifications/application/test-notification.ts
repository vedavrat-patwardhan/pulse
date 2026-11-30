import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import { incrementWindow } from "@/modules/api-access/infrastructure/access-repository";
import { TEST_NOTIFICATION } from "../domain/copy";
import { TEST_NOTIFICATION_LIMIT, TEST_NOTIFICATION_WINDOW_MS } from "../domain/push-endpoint";
import { pushToSubscriptions } from "./dispatch";

/** Sends a test notification to all of the user's devices. */
export async function sendTestNotification(ctx: Ctx): Promise<{ sent: number; failed: number; removed: number }> {
  const subs = await db.pushSubscription.findMany({
    where: { userId: ctx.userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (subs.length === 0) throw new InvalidInputError("Turn on notifications on this device first.");
  const start = new Date(Math.floor(Date.now() / TEST_NOTIFICATION_WINDOW_MS) * TEST_NOTIFICATION_WINDOW_MS);
  if ((await incrementWindow(`push-test:${ctx.userId}`, start)) > TEST_NOTIFICATION_LIMIT) {
    throw new InvalidInputError("You've sent a few tests already. Try again in a few minutes.");
  }
  const result = await pushToSubscriptions(ctx.userId, subs, TEST_NOTIFICATION);
  if (result.sent === 0) throw new InvalidInputError("The test notification couldn't be delivered. Try turning notifications off and on again.");
  return result;
}
