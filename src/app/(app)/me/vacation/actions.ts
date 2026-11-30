"use server";

import { runAction } from "@/lib/run-action";
import {
  deleteVacation,
  endVacation,
  startVacation,
  updateVacation,
  type DeleteVacationInput,
  type EndVacationInput,
  type StartVacationInput,
  type UpdateVacationInput,
} from "@/modules/vacation";

const PATHS = ["/me/vacation", "/me", "/today", "/plan", "/insights"] as const;

export async function startVacationAction(input: StartVacationInput) {
  return runAction(PATHS, (ctx) => startVacation(ctx, input));
}

export async function updateVacationAction(input: UpdateVacationInput) {
  return runAction(PATHS, (ctx) => updateVacation(ctx, input));
}

export async function endVacationAction(input: EndVacationInput = {}) {
  return runAction(PATHS, (ctx) => endVacation(ctx, input));
}

export async function deleteVacationAction(input: DeleteVacationInput) {
  return runAction(PATHS, (ctx) => deleteVacation(ctx, input));
}
