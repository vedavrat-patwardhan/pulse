import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Load .env.local for the integration project (it has no setup file of its own).
try {
  process.loadEnvFile(".env.local");
} catch {
  // not present: the suite is skipped below when DATABASE_URL is unset
}

// `server-only` throws outside the Next server bundle; neutralise it for Node tests.
vi.mock("server-only", () => ({}));

const hasDb = Boolean(process.env.DATABASE_URL);
if (!hasDb) {
  console.warn("[integration] Skipping isolation tests: DATABASE_URL is not set (.env.local missing).");
}

describe.skipIf(!hasDb)("tenant isolation (profile settings)", () => {
  type Mods = {
    db: typeof import("@/lib/db").db;
    getSettings: typeof import("@/modules/profile/application/settings").getSettings;
    updateSettings: typeof import("@/modules/profile/application/settings").updateSettings;
    ensureProfile: typeof import("@/modules/profile/application/ensure-profile").ensureProfile;
    ConflictError: typeof import("@/lib/errors").ConflictError;
    admin: import("@supabase/supabase-js").SupabaseClient;
  };
  let m: Mods;
  const createdUserIds: string[] = [];
  let a = "";
  let b = "";

  async function createAuthUser(): Promise<string> {
    const { data, error } = await m.admin.auth.admin.createUser({
      email: `isolation-${randomUUID()}@example.test`,
      password: randomUUID(),
      email_confirm: true,
    });
    if (error || !data.user) throw new Error(`createUser failed: ${error?.message}`);
    createdUserIds.push(data.user.id);
    return data.user.id;
  }

  beforeAll(async () => {
    const [{ db }, settings, ensure, errors, { createClient }, { requireSecretKey }] =
      await Promise.all([
        import("@/lib/db"),
        import("@/modules/profile/application/settings"),
        import("@/modules/profile/application/ensure-profile"),
        import("@/lib/errors"),
        import("@supabase/supabase-js"),
        import("@/lib/env"),
      ]);
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, requireSecretKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    m = {
      db,
      admin,
      getSettings: settings.getSettings,
      updateSettings: settings.updateSettings,
      ensureProfile: ensure.ensureProfile,
      ConflictError: errors.ConflictError,
    };
    // user_profile.id has an FK to auth.users, so create real auth users.
    a = await createAuthUser();
    b = await createAuthUser();
    await m.ensureProfile(a);
    await m.ensureProfile(b);
    await m.ensureProfile(a); // idempotent
  });

  afterAll(async () => {
    if (!m) return;
    for (const id of createdUserIds) {
      // Deleting the auth user cascades to the profile once the security migration is applied;
      // the explicit delete covers the FK being absent. Each step is best-effort.
      await m.db.userProfile.deleteMany({ where: { id } }).catch(() => undefined);
      await m.admin.auth.admin.deleteUser(id).catch(() => undefined);
    }
    await m.db.$disconnect().catch(() => undefined);
  });

  it("ensureProfile creates exactly one profile and one settings row per user", async () => {
    expect(await m.db.userProfile.count({ where: { id: a } })).toBe(1);
    expect(await m.db.userSettings.count({ where: { userId: a } })).toBe(1);
  });

  it("getSettings only returns the caller's own row", async () => {
    const sa = await m.getSettings({ userId: a, tz: "Asia/Kolkata" });
    const sb = await m.getSettings({ userId: b, tz: "Asia/Kolkata" });
    expect(sa.userId).toBe(a);
    expect(sb.userId).toBe(b);
    expect(sa.id).not.toBe(sb.id);
  });

  it("updateSettings by A never changes B's rows and audits under A", async () => {
    const beforeB = await m.getSettings({ userId: b, tz: "Asia/Kolkata" });
    const sa = await m.getSettings({ userId: a, tz: "Asia/Kolkata" });
    const updated = await m.updateSettings(
      { userId: a, tz: "Asia/Kolkata" },
      { baseVersion: sa.version, patch: { kcalTarget: 2200 } },
    );
    expect(updated.kcalTarget).toBe(2200);
    expect(updated.version).toBe(sa.version + 1);

    const afterB = await m.getSettings({ userId: b, tz: "Asia/Kolkata" });
    expect(afterB).toEqual(beforeB);
    expect(afterB.kcalTarget).not.toBe(2200);

    expect(await m.db.auditLog.count({ where: { userId: a, entity: "user_settings" } })).toBe(1);
    expect(await m.db.auditLog.count({ where: { userId: b } })).toBe(0);
  });

  it("rejects a stale baseVersion with ConflictError", async () => {
    const ctx = { userId: a, tz: "Asia/Kolkata" };
    const current = await m.getSettings(ctx);
    await expect(
      m.updateSettings(ctx, { baseVersion: current.version - 1 || 99, patch: { kcalTarget: 1 } }),
    ).rejects.toBeInstanceOf(m.ConflictError);
    expect((await m.getSettings(ctx)).kcalTarget).toBe(2200);
  });

  it("rejects attempts to write another user's id via the patch", async () => {
    const ctx = { userId: a, tz: "Asia/Kolkata" };
    const current = await m.getSettings(ctx);
    await expect(
      m.updateSettings(ctx, {
        baseVersion: current.version,
        patch: { userId: b } as never,
      }),
    ).rejects.toThrow();
  });
});
