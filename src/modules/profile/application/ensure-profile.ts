import { db } from "@/lib/db";
import { createProfileAndSettings, findProfileState } from "../infrastructure/settings-repository";

/** Creates UserProfile + UserSettings for an authenticated user if missing. Idempotent. */
export async function ensureProfile(userId: string): Promise<void> {
  const state = await findProfileState(db, userId);
  if (state?.settings) return;
  await db.$transaction((tx) => createProfileAndSettings(tx, userId));
}
