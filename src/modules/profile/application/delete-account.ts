import "server-only";
import { z } from "zod";
import type { Ctx } from "@/lib/context";
import { InvalidInputError } from "@/lib/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { removeAllUserPhotos } from "@/modules/metrics/infrastructure/photo-storage";

export const deleteAccountSchema = z.object({ confirmEmail: z.string().trim().min(1).max(320) });
export type DeleteAccountInput = z.input<typeof deleteAccountSchema>;

/**
 * Permanently deletes the caller's account: stored photos first, then the auth user (the FK cascade
 * removes the profile and every row). Nothing is written afterwards. Safe to retry if a step fails.
 */
export async function deleteAccount(ctx: Ctx & { email: string | null }, raw: DeleteAccountInput): Promise<{ deleted: true }> {
  const { confirmEmail } = deleteAccountSchema.parse(raw);
  if (!ctx.email || confirmEmail.toLowerCase() !== ctx.email.toLowerCase()) {
    throw new InvalidInputError("That email doesn't match your account.");
  }
  await removeAllUserPhotos(ctx.userId);
  const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(ctx.userId);
  if (error) throw new Error(`Could not delete the account: ${error.message}`);
  return { deleted: true };
}
