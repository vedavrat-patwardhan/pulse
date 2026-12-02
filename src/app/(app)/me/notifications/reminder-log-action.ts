"use server";

import { z } from "zod";
import { runAction } from "@/lib/run-action";
import { recordCompletedActivity } from "@/modules/day/application/completed-log";
import { logWater } from "@/modules/nutrition/application/water";

const logsSchema = z.array(z.object({
  owner: z.uuid(), id: z.uuid(), kind: z.enum(["walk", "water"]),
  startedAt: z.iso.datetime(), endedAt: z.iso.datetime(),
})).min(1).max(20);

export async function saveAndroidReminderLogsAction(raw: unknown) {
  return runAction(["/today", "/plan", "/nutrition", "/nutrition/water"], async (ctx) => {
    const logs = logsSchema.parse(raw).filter((log) => log.owner === ctx.userId);
    const saved: string[] = [];
    for (const log of logs) {
      try {
        if (log.kind === "water") await logWater(ctx, { id: log.id, amountMl: 250, at: log.startedAt });
        else await recordCompletedActivity(ctx, { ...log, title: "Walk break", category: "walk" });
        saved.push(log.id);
      } catch {
        // The native queue retains this record and retries with the same ID.
      }
    }
    return { saved };
  });
}
