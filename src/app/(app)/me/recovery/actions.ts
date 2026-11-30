"use server";

import { runAction } from "@/lib/run-action";
import {
  deletePain,
  logPain,
  resolvePain,
  saveCheckIn,
  updatePain,
  type LogPainInput,
  type PainRefInput,
  type SaveCheckInInput,
  type UpdatePainInput,
} from "@/modules/recovery";

const PATHS = ["/me/recovery", "/today"] as const;

export async function saveCheckInAction(input: SaveCheckInInput) {
  return runAction(PATHS, (ctx) => saveCheckIn(ctx, input));
}
export async function logPainAction(input: LogPainInput) {
  return runAction(PATHS, (ctx) => logPain(ctx, input));
}
export async function updatePainAction(input: UpdatePainInput) {
  return runAction(PATHS, (ctx) => updatePain(ctx, input));
}
export async function resolvePainAction(input: PainRefInput) {
  return runAction(PATHS, (ctx) => resolvePain(ctx, input));
}
export async function deletePainAction(input: PainRefInput) {
  return runAction(PATHS, (ctx) => deletePain(ctx, input));
}
