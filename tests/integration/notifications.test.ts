import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: (...a: unknown[]) => sendNotification(...a) } }));

process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ||= "test-public-key";
process.env.VAPID_PRIVATE_KEY ||= "test-private-key";
process.env.VAPID_SUBJECT ||= "mailto:test@example.test";
if (!hasDb) console.warn("[integration] Skipping notifications DB tests: DATABASE_URL is not set.");

const SECRET = "test-cron-secret-0123456789";

describe("internal reminders route", () => {
  it("rejects a missing or wrong secret without running the tick", async () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = SECRET;
    try {
      const { POST } = await import("@/app/api/internal/reminders/route");
      const url = "http://localhost/api/internal/reminders";
      expect((await POST(new Request(url, { method: "POST" }))).status).toBe(401);
      expect((await POST(new Request(url, { method: "POST", headers: { "x-cron-secret": "wrong" } }))).status).toBe(401);
      expect((await POST(new Request(url, { method: "POST", headers: { "x-cron-secret": `${SECRET}x` } }))).status).toBe(401);
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prev;
    }
  });
});

describe.skipIf(!hasDb)("notifications module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let n: typeof import("@/modules/notifications");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };

  beforeAll(async () => {
    t = await createTestUsers(2);
    n = await import("@/modules/notifications");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    for (const c of [A, B]) {
      await t.db.userSettings.upsert({
        where: { userId: c.userId },
        create: { userId: c.userId, timezone: c.tz },
        update: { timezone: c.tz },
      });
    }
  });
  afterAll(async () => {
    await t?.cleanup();
  });
  beforeEach(() => {
    sendNotification.mockReset();
  });

  const both = () => [A.userId, B.userId];
  const fixed = (minute: number) => ({ type: "fixed" as const, minute });

  it("creates, lists, updates (version-checked) and deletes rules", async () => {
    const rule = await n.createRule(A, { kind: "water", schedule: fixed(600) });
    expect(rule.version).toBe(1);
    expect((await n.listRules(A)).map((r) => r.id)).toContain(rule.id);

    const off = await n.updateRule(A, { id: rule.id, baseVersion: 1, enabled: false });
    expect(off).toMatchObject({ enabled: false, version: 2 });
    const moved = await n.updateRule(A, { id: rule.id, baseVersion: 2, schedule: fixed(660) });
    expect(moved.schedule).toEqual(fixed(660));
    await expect(n.updateRule(A, { id: rule.id, baseVersion: 1, enabled: true })).rejects.toBeInstanceOf(errors.ConflictError);
    await expect(n.updateRule(A, { id: rule.id, baseVersion: 3, schedule: { type: "interval", everyMin: 60, fromMinute: 900, toMinute: 600 } })).rejects.toThrow();

    await n.deleteRule(A, { id: rule.id });
    expect((await n.listRules(A)).map((r) => r.id)).not.toContain(rule.id);
    await expect(n.deleteRule(A, { id: rule.id })).rejects.toBeInstanceOf(errors.NotFoundError);
  });

  it("keeps users' rules apart", async () => {
    const rule = await n.createRule(A, { kind: "walk", schedule: fixed(700) });
    expect((await n.listRules(B)).map((r) => r.id)).not.toContain(rule.id);
    await expect(n.updateRule(B, { id: rule.id, baseVersion: 1, enabled: false })).rejects.toBeInstanceOf(errors.NotFoundError);
    await expect(n.deleteRule(B, { id: rule.id })).rejects.toBeInstanceOf(errors.NotFoundError);
    expect((await n.listRules(A)).find((r) => r.id === rule.id)?.enabled).toBe(true);
  });

  it("syncs default rules from onboarding prefs, idempotently", async () => {
    await t.db.userSettings.update({
      where: { userId: B.userId },
      data: { wakeMinute: 340, bedMinute: 1350, reminderPrefs: { wake: true, water: true } },
    });
    const first = await n.syncRulesFromPrefs(B);
    expect(first.created).toBeGreaterThan(0);
    expect((await n.syncRulesFromPrefs(B)).created).toBe(0);
    const rules = await n.listRules(B);
    expect(rules.find((r) => r.kind === "wake")).toMatchObject({ enabled: true, schedule: { type: "fixed", minute: 340 } });
    expect(rules.find((r) => r.kind === "water")?.enabled).toBe(true);
    expect(rules.find((r) => r.kind === "movement")?.enabled).toBe(false);
  });

  it("pauses and resumes all reminders", async () => {
    const now = new Date("2026-12-01T10:00:00Z");
    await n.createRule(A, { kind: "mobility", schedule: fixed(800) });
    const { until } = await n.snoozeAll(A, { minutes: 60 }, now);
    expect(until?.toISOString()).toBe("2026-12-01T11:00:00.000Z");
    expect((await n.listRules(A)).every((r) => r.snoozedUntil?.getTime() === until?.getTime())).toBe(true);
    expect((await n.listRules(B)).some((r) => r.snoozedUntil !== null)).toBe(false);
    await n.resumeAll(A);
    expect((await n.listRules(A)).every((r) => r.snoozedUntil === null)).toBe(true);
  });

  it("stores quiet hours with an on/off switch that keeps the times", async () => {
    await n.setQuietHours(A, { enabled: true, startMinute: 1320, endMinute: 390 });
    expect(await n.getQuietHours(A)).toEqual({ enabled: true, startMinute: 1320, endMinute: 390 });
    await n.setQuietHours(A, { enabled: false, startMinute: 1320, endMinute: 390 });
    expect(await n.getQuietHours(A)).toEqual({ enabled: false, startMinute: 1320, endMinute: 390 });
  });

  const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: "p256dh-key", auth: "auth-key" }, userAgent: "vitest" });

  it("re-binds a push subscription to whoever saves it last", async () => {
    const endpoint = `https://push.example.test/${crypto.randomUUID()}`;
    await n.savePushSubscription(A, sub(endpoint));
    await n.savePushSubscription(B, sub(endpoint));
    const rows = await t.db.pushSubscription.findMany({ where: { endpoint } });
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).toBe(B.userId);
    expect((await n.deletePushSubscription(A, { endpoint })).removed).toBe(0);
    expect((await n.deletePushSubscription(B, { endpoint })).removed).toBe(1);
    await expect(n.savePushSubscription(A, { ...sub("http://insecure.test/x") })).rejects.toThrow();
  });

  it("runReminderTick sends, marks lastSentAt, and prunes gone subscriptions", async () => {
    // A user whose only rule is a fixed 12:00 (IST) reminder.
    const tick = await t.db.reminderRule.findMany({ where: { userId: A.userId } });
    await t.db.reminderRule.deleteMany({ where: { userId: A.userId, id: { in: tick.map((r) => r.id) } } });
    const rule = await n.createRule(A, { kind: "check_in", schedule: fixed(12 * 60), respectQuietHours: false });
    const good = `https://push.example.test/good-${crypto.randomUUID()}`;
    const gone = `https://push.example.test/gone-${crypto.randomUUID()}`;
    await n.savePushSubscription(A, sub(good));
    await n.savePushSubscription(A, sub(gone));
    sendNotification.mockImplementation(async (s: { endpoint: string }) => {
      if (s.endpoint === gone) throw Object.assign(new Error("gone"), { statusCode: 410 });
    });

    const now = new Date("2026-12-01T06:31:00Z"); // 12:01 IST
    const result = await n.runReminderTick(now, { userIds: both() });
    expect(result.notifications).toBeGreaterThanOrEqual(1);
    expect(result.removedSubscriptions).toBeGreaterThanOrEqual(1);

    const options = sendNotification.mock.calls.find((c) => (c[0] as { endpoint: string }).endpoint === good)?.[2];
    expect(options).toMatchObject({ TTL: 900, urgency: "normal" });
    const after = await t.db.reminderRule.findUniqueOrThrow({ where: { id: rule.id } });
    expect(after.lastSentAt?.toISOString()).toBe(now.toISOString());
    expect(await t.db.pushSubscription.findUnique({ where: { endpoint: gone } })).toBeNull();
    const kept = await t.db.pushSubscription.findUnique({ where: { endpoint: good } });
    expect(kept?.lastSuccessAt).not.toBeNull();
    expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "push_subscription", action: "delete" } })).toBeGreaterThanOrEqual(1);

    // A second tick in the same window sends nothing for this user.
    sendNotification.mockClear();
    await n.runReminderTick(new Date("2026-12-01T06:33:00Z"), { userIds: both() });
    expect(sendNotification.mock.calls.filter((c) => (c[0] as { endpoint: string }).endpoint === good)).toHaveLength(0);
  });

  it("one failing device or user never aborts the tick", async () => {
    const endpoint = `https://push.example.test/flaky-${crypto.randomUUID()}`;
    await n.savePushSubscription(B, sub(endpoint));
    await t.db.reminderRule.create({
      data: { id: crypto.randomUUID(), userId: B.userId, kind: "check_in", schedule: fixed(13 * 60), respectQuietHours: false },
    });
    sendNotification.mockRejectedValue(Object.assign(new Error("boom"), { statusCode: 500 }));
    await expect(n.runReminderTick(new Date("2026-12-01T07:31:00Z"), { userIds: both() })).resolves.toBeDefined();
    const row = await t.db.pushSubscription.findUniqueOrThrow({ where: { endpoint } });
    expect(row.failedCount).toBeGreaterThanOrEqual(1);
  });

  it("sendTestNotification needs a device and reports delivery", async () => {
    await t.db.pushSubscription.deleteMany({ where: { userId: A.userId } });
    await expect(n.sendTestNotification(A)).rejects.toBeInstanceOf(errors.InvalidInputError);
    await n.savePushSubscription(A, sub(`https://push.example.test/t-${crypto.randomUUID()}`));
    sendNotification.mockResolvedValue({});
    expect((await n.sendTestNotification(A)).sent).toBe(1);
  });
});
