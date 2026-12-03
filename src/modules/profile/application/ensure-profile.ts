import { db } from "@/lib/db";
import { createProfileAndSettings, findProfileState } from "../infrastructure/settings-repository";

/** Ensures the profile exists and returns the fields every signed-in page needs. */
export async function ensureProfile(userId: string) {
  const state = await findProfileState(db, userId);
  if (state?.settings) return { onboardedAt: state.onboardedAt, tz: state.settings.timezone };
  await db.$transaction((tx) => createProfileAndSettings(tx, userId));
  const saved = await findProfileState(db, userId);
  return { onboardedAt: saved?.onboardedAt ?? null, tz: saved?.settings?.timezone ?? "Asia/Kolkata" };
}
