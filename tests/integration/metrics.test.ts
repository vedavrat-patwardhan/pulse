import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

vi.mock("server-only", () => ({}));
if (!hasDb) console.warn("[integration] Skipping metrics tests: DATABASE_URL is not set.");

// 1x1 transparent PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

describe.skipIf(!hasDb)("metrics module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let m: typeof import("@/modules/metrics");
  let errors: typeof import("@/lib/errors");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

  beforeAll(async () => {
    t = await createTestUsers(2);
    m = await import("@/modules/metrics");
    errors = await import("@/lib/errors");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  describe("health metrics", () => {
    it("stores canonical units, idempotent on client id, and rejects implausible values", async () => {
      const id = randomUUID();
      const w = await m.addMetric(A, { id, type: "weight", value: 176, unit: "lb", measuredAt: daysAgo(40) });
      expect(w).toMatchObject({ value: 79.83, unit: "kg", source: "manual", isEstimate: false });
      expect((await m.addMetric(A, { id, type: "weight", value: 70, unit: "kg" })).value).toBe(79.83);
      await expect(m.addMetric(A, { id: randomUUID(), type: "weight", value: 780, unit: "kg" })).rejects.toThrow();
      await expect(m.addMetric(A, { id: randomUUID(), type: "resting_hr", value: 56, unit: "lb" })).rejects.toThrow();
    });

    it("computes the overview: latest, 7-day average gating, deltas, estimate tag", async () => {
      for (const [d, v] of [[35, 79.5], [10, 79.2], [8, 79], [3, 78.4], [2, 78.2], [1, 78.1], [0, 78]] as const) {
        await m.addMetric(A, { id: randomUUID(), type: "weight", value: v, unit: "kg", measuredAt: daysAgo(d) });
      }
      await m.addMetric(A, { id: randomUUID(), type: "body_fat_pct", value: 29.2, unit: "%", source: "smart_scale:x" });
      const o = await m.getBodyOverview(A);
      const weight = o.metrics.find((x) => x.type === "weight")!;
      expect(weight.latest.value).toBe(78);
      expect(weight.rolling7).toBe(78.18); // 78.4, 78.2, 78.1, 78 in the 7-day window
      expect(weight.sinceBaseline).toEqual({ from: 79.83, to: 78, change: -1.83 });
      expect(weight.vs30d?.from).toBe(79.5);
      expect(weight.trend.status).toBe("ok");
      const fat = o.metrics.find((x) => x.type === "body_fat_pct")!;
      expect(fat.latest.isEstimate).toBe(true);
      expect(fat.rolling7).toBeNull();
      expect(fat.trend.status).toBe("not_enough_data");
    });

    it("returns series with rolling averages, updates with version check + audit, soft-deletes", async () => {
      const s = await m.getMetricSeries(A, { type: "weight", from: "2026-01-01", to: "2099-01-01" });
      expect(s.points.length).toBe(8);
      expect(s.points.at(-1)!.rolling7).toBe(78.18);
      const p = s.points.at(-1)!;
      const u = await m.updateMetric(A, { id: p.id, type: "weight", value: 77.9, unit: "kg", baseVersion: p.version });
      expect(u.value).toBe(77.9);
      await expect(m.updateMetric(A, { id: p.id, type: "weight", value: 77, unit: "kg", baseVersion: 1 })).rejects.toBeInstanceOf(errors.ConflictError);
      await m.deleteMetric(A, { id: p.id });
      expect((await m.getMetricSeries(A, { type: "weight", from: "2026-01-01", to: "2099-01-01" })).points.length).toBe(7);
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entity: "health_metric", entityId: p.id } })).toBe(2);
    });
  });

  describe("measurements", () => {
    it("converts inches to cm, tracks baseline deltas and compares two dates", async () => {
      await m.addMeasurement(A, { id: randomUUID(), site: "waist_navel", value: 38, unit: "in", measuredAt: daysAgo(30) });
      const latest = await m.addMeasurement(A, { id: randomUUID(), site: "waist_navel", value: 37, unit: "in", measuredAt: daysAgo(1) });
      expect(latest).toMatchObject({ valueCm: 93.98, enteredValue: 37, enteredUnit: "in" });
      await m.addMeasurement(A, { id: randomUUID(), site: "arm", side: "left", value: 34, unit: "cm", measuredAt: daysAgo(1) });
      const o = await m.getBodyOverview(A);
      const waist = o.measurements.find((x) => x.site === "waist_navel")!;
      expect(waist.deltaCm).toBe(-2.54);
      expect(o.measurements.find((x) => x.site === "arm")).toMatchObject({ side: "left", deltaCm: null });

      const fmt = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: A.tz });
      const cmp = await m.compareMeasurements(A, { dateA: fmt(daysAgo(30)), dateB: fmt(daysAgo(0)) });
      const w = cmp.find((x) => x.site === "waist_navel")!;
      expect(w.a?.valueCm).toBe(96.52);
      expect(w.b?.valueCm).toBe(93.98);
      expect(w.deltaCm).toBe(-2.54);
      expect(cmp.find((x) => x.site === "arm")).toMatchObject({ a: null, deltaCm: null });
    });
    it("updates and deletes with audit; foreign ids are not found", async () => {
      const x = await m.addMeasurement(A, { id: randomUUID(), site: "chest", value: 100, unit: "cm" });
      const u = await m.updateMeasurement(A, { id: x.id, site: "chest", value: 101, unit: "cm", baseVersion: x.version });
      expect(u.valueCm).toBe(101);
      await expect(m.deleteMeasurement(B, { id: x.id })).rejects.toBeInstanceOf(errors.NotFoundError);
      await m.deleteMeasurement(A, { id: x.id });
      expect(await t.db.auditLog.count({ where: { userId: A.userId, entityId: x.id } })).toBe(2);
    });
  });

  describe("photos", () => {
    it("issues an upload URL scoped to the user's folder, then confirms and lists with short-lived URLs", async () => {
      const id = randomUUID();
      const up = await m.createPhotoUpload(A, { id, pose: "front", contentType: "image/png", bytes: PNG.length });
      expect(up.path).toBe(`photos/${A.userId}/${id}.png`);
      expect(up.signedUrl).toContain(encodeURIComponent(A.userId).replace(/%2F/g, "/"));
      expect(JSON.stringify(up)).not.toMatch(/sb_secret/);

      await expect(m.confirmPhoto(A, { id, widthPx: 1, heightPx: 1 })).rejects.toBeInstanceOf(errors.InvalidInputError); // nothing uploaded yet
      expect(await m.listPhotos(A)).toEqual([]); // pending rows are never listed

      const { createClient } = await import("@supabase/supabase-js");
      const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
      const res = await anon.storage.from(up.bucket).uploadToSignedUrl(up.path, up.token, PNG, { contentType: "image/png" });
      expect(res.error).toBeNull();

      await m.confirmPhoto(A, { id, widthPx: 1, heightPx: 1 });
      const list = await m.listPhotos(A);
      expect(list).toHaveLength(1);
      expect(list[0]!.url).toContain("token=");
      expect(list[0]!.url).toContain(`photos/${A.userId}/${id}`);
      expect((await fetch(list[0]!.url!)).status).toBe(200);

      expect(await m.listPhotos(B)).toEqual([]);
      await expect(m.confirmPhoto(B, { id, widthPx: 1, heightPx: 1 })).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(m.deletePhoto(B, { id })).rejects.toBeInstanceOf(errors.NotFoundError);

      await m.deletePhoto(A, { id });
      expect(await m.listPhotos(A)).toEqual([]);
      const row = await t.db.progressPhoto.findUniqueOrThrow({ where: { id } });
      expect(row.deletedAt).not.toBeNull();
    });

    it("never signs or removes a stored path outside the caller's folder", async () => {
      const id = randomUUID();
      await t.db.progressPhoto.create({
        data: { id, userId: A.userId, storagePath: `photos/${B.userId}/${randomUUID()}.png`, takenAt: new Date(), localDate: new Date("2026-12-07T00:00:00Z"), pose: "front", bytes: 10, widthPx: 1, heightPx: 1 },
      });
      expect(await m.listPhotos(A)).toEqual([]);
      await expect(m.confirmPhoto(A, { id, widthPx: 1, heightPx: 1 })).rejects.toBeInstanceOf(errors.NotFoundError);
      await expect(m.deletePhoto(A, { id })).resolves.toEqual({ id }); // row goes, the foreign object is left alone
    });

    it("rejects bad types and oversize files; a user's path never leaks into another's folder", async () => {
      await expect(m.createPhotoUpload(A, { id: randomUUID(), contentType: "image/gif" as never, bytes: 10 })).rejects.toThrow();
      await expect(m.createPhotoUpload(A, { id: randomUUID(), contentType: "image/jpeg", bytes: 11 * 1024 * 1024 })).rejects.toThrow();
      const b = await m.createPhotoUpload(B, { id: randomUUID(), contentType: "image/jpeg", bytes: 1000 });
      expect(b.path.startsWith(`photos/${B.userId}/`)).toBe(true);
      expect(b.path).not.toContain(A.userId);
    });
  });
});
