import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ensureProfile } from "@/modules/profile/application/ensure-profile";

export type AuthUser = { id: string; email: string | null };

// Verified with the Supabase Auth server (getUser), never trusting cookies alone.
const loadUser = cache(async (): Promise<AuthUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? null };
});

// One profile bootstrap per request per user.
export const ensureProfileOnce = cache((userId: string) => ensureProfile(userId));

export async function getUser(): Promise<AuthUser | null> {
  return loadUser();
}

export async function requireUser(): Promise<AuthUser> {
  const user = await loadUser();
  if (!user) redirect("/login");
  await ensureProfileOnce(user.id);
  return user;
}
