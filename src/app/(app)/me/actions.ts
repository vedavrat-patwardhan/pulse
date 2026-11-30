"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { runAction } from "@/lib/run-action";
import { deleteAccount, type DeleteAccountInput } from "@/modules/profile/application/delete-account";
import { updateSettings } from "@/modules/profile/application/settings";
import { setTargets, type SetTargetsInput } from "@/modules/targets";

type UpdateSettingsInput = Parameters<typeof updateSettings>[1];

// Targets and timezone feed Today, Plan, Nutrition and the insights, so refresh them all.
const PATHS = ["/me", "/me/sleep", "/me/steps", "/today", "/plan", "/nutrition", "/insights"] as const;

export async function setTargetsAction(input: SetTargetsInput) {
  return runAction(PATHS, (ctx) => setTargets(ctx, input));
}

export async function updateSettingsAction(input: UpdateSettingsInput) {
  return runAction(PATHS, (ctx) => updateSettings(ctx, input));
}

/** Deletes the account, clears the session cookies and sends the user to /login. Never returns on success. */
export async function deleteAccountAction(input: DeleteAccountInput): Promise<ActionResult<never>> {
  const result = await runAction([], (ctx) => deleteAccount(ctx, input));
  if (!result.ok) return result;
  const jar = await cookies();
  for (const c of jar.getAll()) if (c.name.startsWith("sb-")) jar.delete(c.name);
  redirect("/login?deleted=1");
}
