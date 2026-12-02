"use server";

import { runAction } from "@/lib/run-action";
import { draftDayLog, saveReviewedDayLog } from "@/modules/assistant/application/day-log";

export async function draftDayLogAction(input: unknown) {
  return runAction([], (ctx) => draftDayLog(ctx, input));
}

export async function saveDayLogAction(input: unknown) {
  return runAction(["/today", "/plan", "/nutrition", "/nutrition/water", "/train/history"], (ctx) => saveReviewedDayLog(ctx, input));
}
