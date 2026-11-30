import { randomUUID } from "node:crypto";

// Load .env.local for the integration project (it has no setup file of its own).
try {
  process.loadEnvFile(".env.local");
} catch {
  // not present: suites are skipped when DATABASE_URL is unset
}

export const hasDb = Boolean(process.env.DATABASE_URL);

/**
 * Creates real auth users (user_profile.id has an FK to auth.users) plus their profile rows.
 * Test files must `vi.mock("server-only", () => ({}))` before importing app modules.
 */
export async function createTestUsers(count: number) {
  const [{ db }, { ensureProfile }, { createClient }, { requireSecretKey }] = await Promise.all([
    import("@/lib/db"),
    import("@/modules/profile/application/ensure-profile"),
    import("@supabase/supabase-js"),
    import("@/lib/env"),
  ]);
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, requireSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const { data, error } = await admin.auth.admin.createUser({
      email: `phase3-${randomUUID()}@example.test`,
      password: randomUUID(),
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
    ids.push(data.user.id);
    await ensureProfile(data.user.id);
  }
  const ctx = (userId: string) => ({ userId, tz: "Asia/Kolkata" });
  async function cleanup() {
    for (const id of ids) {
      await db.userProfile.deleteMany({ where: { id } }).catch(() => undefined);
      await admin.auth.admin.deleteUser(id).catch(() => undefined);
    }
    await db.$disconnect().catch(() => undefined);
  }
  return { db, ids, ctx, cleanup };
}
