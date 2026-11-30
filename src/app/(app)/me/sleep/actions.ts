"use server";

import { runAction } from "@/lib/run-action";
import { deleteSleepLog, upsertSleepLog, type DeleteSleepLogInput, type UpsertSleepLogInput } from "@/modules/sleep";

const PATHS = ["/me/sleep", "/me", "/today", "/insights"] as const;

export async function upsertSleepLogAction(input: UpsertSleepLogInput) {
  return runAction(PATHS, (ctx) => upsertSleepLog(ctx, input));
}

export async function deleteSleepLogAction(input: DeleteSleepLogInput) {
  return runAction(PATHS, (ctx) => deleteSleepLog(ctx, input));
}
