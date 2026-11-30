import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { requireUser, type AuthUser } from "@/lib/auth";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";

const DEFAULT_TZ = "Asia/Kolkata";

const loadProfileState = cache(async (userId: string) => {
  const [settings, profile] = await Promise.all([
    db.userSettings.findUnique({ where: { userId }, select: { timezone: true } }),
    db.userProfile.findUnique({ where: { id: userId }, select: { onboardedAt: true } }),
  ]);
  return { tz: settings?.timezone ?? DEFAULT_TZ, onboardedAt: profile?.onboardedAt ?? null };
});

/** requireUser + the user's timezone. The only way server actions/pages build a Ctx. */
export async function getCtx(): Promise<Ctx & { email: string | null }> {
  const user = await requireUser();
  const { tz } = await loadProfileState(user.id);
  return { userId: user.id, tz, email: user.email };
}

/** Like requireUser, but sends users who haven't finished onboarding to /onboarding. */
export async function requireOnboardedUser(): Promise<AuthUser> {
  const user = await requireUser();
  const { onboardedAt } = await loadProfileState(user.id);
  if (!onboardedAt) redirect("/onboarding");
  return user;
}

/**
 * Ctx for pages inside the (app) shell. Layout redirects in Next don't stop the page from
 * rendering in parallel, so every app page must enforce onboarding itself; otherwise a page
 * could, for example, create an empty daily plan before onboarding creates the templates.
 */
export async function getAppCtx(): Promise<Ctx & { email: string | null }> {
  const user = await requireOnboardedUser();
  const { tz } = await loadProfileState(user.id);
  return { userId: user.id, tz, email: user.email };
}
