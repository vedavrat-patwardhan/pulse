"use server";

import { runAction } from "@/lib/run-action";
import { revokeToken } from "@/modules/api-access/application/tokens";
import { issuePairingCode, verifyOwnWatch } from "@/modules/wear/device";

export async function issueWatchPairingAction() {
  return runAction([], issuePairingCode);
}

export async function revokeWatchAction(id: string) {
  return runAction(["/me/wear"], async (ctx) => {
    await revokeToken(ctx, { id: await verifyOwnWatch(ctx, id) });
    return id;
  });
}
