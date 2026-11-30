import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping delete-account tests: DATABASE_URL is not set.");

describe.skipIf(!hasDb)("deleteAccount", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let admin: ReturnType<typeof import("@/lib/supabase/admin").createSupabaseAdminClient>;

  beforeAll(async () => {
    t = await createTestUsers(2);
    admin = (await import("@/lib/supabase/admin")).createSupabaseAdminClient();
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  it("refuses a wrong confirmation email and deletes nothing", async () => {
    const { deleteAccount } = await import("@/modules/profile/application/delete-account");
    const [id] = t.ids;
    await expect(deleteAccount({ ...t.ctx(id), email: "me@example.test" }, { confirmEmail: "other@example.test" })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(await t.db.userProfile.findUnique({ where: { id } })).not.toBeNull();
  });

  it("removes stored photos, the auth user and every row; leaves other users alone", async () => {
    const { deleteAccount } = await import("@/modules/profile/application/delete-account");
    const [victim, other] = t.ids;
    const { data: u } = await admin.auth.admin.getUserById(victim);
    const email = u.user!.email!;
    const bucket = admin.storage.from("progress-photos");
    const png = new Uint8Array([137, 80, 78, 71]);
    const photoIds = [randomUUID(), randomUUID()];
    for (const id of photoIds) {
      const up = await bucket.upload(`photos/${victim}/${id}.png`, png, { contentType: "image/png" });
      expect(up.error).toBeNull();
      await t.db.progressPhoto.create({
        data: { id, userId: victim, storagePath: `photos/${victim}/${id}.png`, takenAt: new Date(), localDate: new Date("2026-12-07T00:00:00Z"), pose: "front", widthPx: 1, heightPx: 1 },
      });
    }
    const keepId = randomUUID();
    await bucket.upload(`photos/${other}/${keepId}.png`, png, { contentType: "image/png" });
    await t.db.waterLog.create({ data: { id: randomUUID(), userId: victim, amountMl: 250, loggedAt: new Date(), localDate: new Date("2026-12-07T00:00:00Z") } });

    await expect(deleteAccount({ ...t.ctx(victim), email }, { confirmEmail: ` ${email.toUpperCase()} ` })).resolves.toEqual({ deleted: true });

    expect(await t.db.userProfile.findUnique({ where: { id: victim } })).toBeNull();
    expect(await t.db.progressPhoto.count({ where: { userId: victim } })).toBe(0);
    expect(await t.db.waterLog.count({ where: { userId: victim } })).toBe(0);
    expect((await admin.auth.admin.getUserById(victim)).data.user).toBeNull();
    expect((await bucket.list(`photos/${victim}`)).data ?? []).toHaveLength(0);
    expect((await bucket.list(`photos/${other}`)).data?.map((o) => o.name)).toEqual([`${keepId}.png`]);
    expect(await t.db.userProfile.findUnique({ where: { id: other } })).not.toBeNull();
    await bucket.remove([`photos/${other}/${keepId}.png`]);
  });
});
