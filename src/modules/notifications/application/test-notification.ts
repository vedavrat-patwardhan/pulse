import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { InvalidInputError } from "@/lib/errors";
import { TEST_NOTIFICATION } from "../domain/copy";
import { pushToSubscriptions } from "./dispatch";

/** Sends a test notification to all of the user's devices. */
export async function sendTestNotification(ctx: Ctx): Promise<{ sent: number; failed: number; removed: number }> {
  const subs = await db.pushSubscription.findMany({
    where: { userId: ctx.userId },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  if (subs.length === 0) throw new InvalidInputError("Turn on notifications on this device first.");
  const result = await pushToSubscriptions(ctx.userId, subs, TEST_NOTIFICATION);
  if (result.sent === 0) throw new InvalidInputError("The test notification couldn't be delivered. Try turning notifications off and on again.");
  return result;
}
