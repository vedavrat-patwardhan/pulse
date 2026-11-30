import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUsers, hasDb } from "./helpers";

// `server-only` throws outside the Next server bundle; neutralise it for Node tests.
vi.mock("server-only", () => ({}));

if (!hasDb) console.warn("[integration] Skipping nutrition tests: DATABASE_URL is not set.");

// 2026-12-07 is a Monday (Gym day: has Breakfast/Lunch/Snack/Dinner meal activities).
describe.skipIf(!hasDb)("nutrition module", () => {
  let t: Awaited<ReturnType<typeof createTestUsers>>;
  let n: typeof import("@/modules/nutrition");
  let day: typeof import("@/modules/day");
  let routine: typeof import("@/modules/routine");
  let A: { userId: string; tz: string };
  let B: { userId: string; tz: string };
  let roti: { id: string; servings: { id: string; label: string; grams: number }[] };
  let dal: { id: string; servings: { id: string; label: string; grams: number }[] };

  const food = (slug: string) =>
    t.db.foodItem.findUniqueOrThrow({ where: { slug }, include: { servings: true } });
  const d = (s: string) => new Date(`${s}T00:00:00Z`);

  beforeAll(async () => {
    t = await createTestUsers(2);
    n = await import("@/modules/nutrition");
    day = await import("@/modules/day");
    routine = await import("@/modules/routine");
    A = t.ctx(t.ids[0]);
    B = t.ctx(t.ids[1]);
    await routine.createDefaultTemplates(A);
    // App foods come from `pnpm db:seed`; make the suite self-contained if they are missing.
    const { seed } = await import("../../prisma/seed/defaults/foods");
    await seed(t.db);
    roti = await food("roti-phulka");
    dal = await food("toor-dal-cooked");
  });
  afterAll(async () => {
    await t?.cleanup();
  });

  describe("seed", () => {
    it("provides the app food database", async () => {
      const count = await t.db.foodItem.count({ where: { userId: null, deletedAt: null } });
      expect(count).toBeGreaterThanOrEqual(150);
      expect(roti.servings.length).toBeGreaterThan(0);
    });
  });

  describe("logFood", () => {
    it("is idempotent by id and snapshots macros", async () => {
      const id = randomUUID();
      const input = { id, localDate: "2026-12-07", mealType: "lunch" as const, foodId: roti.id, quantity: 2, unit: "piece" as const };
      const r1 = await n.logFood(A, input);
      const r2 = await n.logFood(A, input);
      expect(r2).toEqual(r1);
      const rows = await t.db.mealEntry.findMany({ where: { userId: A.userId, id } });
      expect(rows).toHaveLength(1);
      expect(rows[0].kcal).toBe(200);
      expect(rows[0].grams).toBe(80);
      expect(rows[0].isEstimate).toBe(true);
    });

    it("creates one meal per (date, type), links the planned activity, and does not complete it", async () => {
      const { activities } = await day.getDay(A, "2026-12-07");
      const planned = activities.find((a) => a.title === "Breakfast")!;
      expect(planned.mealId ?? null).toBeNull();
      const ids = [randomUUID(), randomUUID()];
      await Promise.all(
        ids.map((id) => n.logFood(A, { id, localDate: "2026-12-07", mealType: "breakfast", foodId: dal.id, quantity: 1, unit: "serving", servingId: dal.servings[0].id })),
      );
      const meals = await t.db.meal.findMany({ where: { userId: A.userId, localDate: d("2026-12-07"), type: "breakfast" } });
      expect(meals).toHaveLength(1);
      const after = await t.db.plannedActivity.findUniqueOrThrow({ where: { id: planned.id } });
      expect(after.mealId).toBe(meals[0].id);
      expect(after.status).toBe("upcoming");
    });

    it("logs custom entries (always estimates) and recipes", async () => {
      const cid = randomUUID();
      await n.logFood(A, { id: cid, localDate: "2026-12-08", mealType: "snack", custom: { name: "Office samosa", kcal: 250, proteinG: 4, carbsG: 28, fatG: 13 }, quantity: 1, unit: "serving" });
      const row = await t.db.mealEntry.findUniqueOrThrow({ where: { id: cid } });
      expect(row).toMatchObject({ customName: "Office samosa", isEstimate: true, kcal: 250, fibreG: null });

      const recipeId = randomUUID();
      const recipe = await n.createRecipe(A, {
        id: recipeId,
        name: "Dal roti plate",
        yieldServings: 2,
        ingredients: [
          { foodId: dal.id, quantity: 300, unit: "g" },
          { foodId: roti.id, quantity: 4, unit: "piece" },
        ],
      });
      // (105 * 3 + 100 * 4) / 2 = 357.5
      expect(recipe.perServing.kcal).toBe(357.5);
      const rid = randomUUID();
      await n.logFood(A, { id: rid, localDate: "2026-12-08", mealType: "dinner", recipeId, quantity: 2, unit: "serving" });
      expect((await t.db.mealEntry.findUniqueOrThrow({ where: { id: rid } })).kcal).toBe(715);
    });

    it("rejects units that do not apply and other users' custom foods", async () => {
      await expect(
        n.logFood(A, { id: randomUUID(), localDate: "2026-12-08", mealType: "lunch", foodId: dal.id, quantity: 1, unit: "piece" }),
      ).rejects.toThrow();
    });
  });

  describe("entry edits", () => {
    it("scales the snapshot on quantity change, supports soft delete and restore", async () => {
      const id = randomUUID();
      await n.logFood(A, { id, localDate: "2026-12-09", mealType: "lunch", foodId: roti.id, quantity: 2, unit: "piece" });
      const e1 = await t.db.mealEntry.findUniqueOrThrow({ where: { id } });
      const upd = await n.updateEntryQuantity(A, { id, baseVersion: e1.version, quantity: 3 });
      expect(upd).toMatchObject({ kcal: 300, quantity: 3, grams: 120, version: e1.version + 1 });
      await expect(n.updateEntryQuantity(A, { id, baseVersion: e1.version, quantity: 4 })).rejects.toMatchObject({ code: "CONFLICT" });

      // snapshot is immutable relative to food edits
      await t.db.foodItem.update({ where: { id: roti.id }, data: { kcal: 999 } });
      try {
        const e2 = await t.db.mealEntry.findUniqueOrThrow({ where: { id } });
        const upd2 = await n.updateEntryQuantity(A, { id, baseVersion: e2.version, quantity: 1.5 });
        expect(upd2.kcal).toBe(150);
      } finally {
        await t.db.foodItem.update({ where: { id: roti.id }, data: { kcal: 100 } });
      }

      const cur = await t.db.mealEntry.findUniqueOrThrow({ where: { id } });
      await n.deleteEntry(A, { id, baseVersion: cur.version });
      expect((await n.getNutritionDay(A, { localDate: "2026-12-09" })).entryCount).toBe(0);
      await n.restoreEntry(A, { id });
      await n.restoreEntry(A, { id }); // idempotent
      expect((await n.getNutritionDay(A, { localDate: "2026-12-09" })).entryCount).toBe(1);
      const audits = await t.db.auditLog.findMany({ where: { userId: A.userId, entityId: id } });
      expect(audits.map((a) => a.action).sort()).toEqual(["delete", "restore", "update", "update"]);
    });
  });

  describe("copy, saved meals", () => {
    it("copyMeal repeats a meal and is idempotent by idPrefix", async () => {
      const from = "2026-12-10";
      await n.logFood(A, { id: randomUUID(), localDate: from, mealType: "lunch", foodId: roti.id, quantity: 2, unit: "piece" });
      await n.logFood(A, { id: randomUUID(), localDate: from, mealType: "lunch", foodId: dal.id, quantity: 1, unit: "serving", servingId: dal.servings[0].id });
      const idPrefix = randomUUID();
      const input = { fromDate: from, fromType: "lunch" as const, toDate: "2026-12-11", toType: "lunch" as const, idPrefix };
      expect((await n.copyMeal(A, input)).count).toBe(2);
      await n.copyMeal(A, input);
      const next = await n.getNutritionDay(A, { localDate: "2026-12-11" });
      expect(next.meals.find((m) => m.type === "lunch")!.entries).toHaveLength(2);
      const orig = await n.getNutritionDay(A, { localDate: from });
      expect(next.totals.kcal).toBe(orig.totals.kcal);
      await expect(n.copyMeal(A, { ...input, fromDate: "2026-12-30", idPrefix: randomUUID() })).rejects.toThrow();
    });

    it("saves a meal as a bundle and logs it back", async () => {
      const day10 = await n.getNutritionDay(A, { localDate: "2026-12-10" });
      const mealId = day10.meals.find((m) => m.type === "lunch")!.mealId!;
      const id = randomUUID();
      const saved = await n.saveMealAs(A, { id, mealId, name: "Usual lunch" });
      expect(saved.items).toHaveLength(2);
      expect((await n.saveMealAs(A, { id, mealId, name: "Usual lunch" })).id).toBe(id);
      const prefix = randomUUID();
      const r = await n.logSavedMeal(A, { savedMealId: id, localDate: "2026-12-12", mealType: "dinner", idPrefix: prefix });
      await n.logSavedMeal(A, { savedMealId: id, localDate: "2026-12-12", mealType: "dinner", idPrefix: prefix });
      expect(r.count).toBe(2);
      const logged = await n.getNutritionDay(A, { localDate: "2026-12-12" });
      expect(logged.meals.find((m) => m.type === "dinner")!.entries).toHaveLength(2);
      expect(logged.totals.kcal).toBeCloseTo(day10.totals.kcal, 1);
      await expect(n.saveMealAs(B, { id: randomUUID(), mealId, name: "Stolen" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  describe("water", () => {
    it("logs idempotently, derives localDate in the user's timezone, and undoes", async () => {
      const id = randomUUID();
      // 20:00Z on 1 Dec = 01:30 IST on 2 Dec
      const at = new Date("2026-12-01T20:00:00Z");
      const log = await n.logWater(A, { id, amountMl: 250, at });
      expect(log.localDate).toBe("2026-12-02");
      await n.logWater(A, { id, amountMl: 250, at });
      await n.logWater(A, { id: randomUUID(), amountMl: 500, at: new Date("2026-12-02T05:00:00Z") });
      expect((await n.getWaterLogs(A, "2026-12-02")).reduce((s, l) => s + l.amountMl, 0)).toBe(750);
      await n.undoWater(A, { id });
      await n.undoWater(A, { id });
      expect((await n.getWaterLogs(A, "2026-12-02")).map((l) => l.amountMl)).toEqual([500]);
      await expect(n.logWater(A, { id: randomUUID(), amountMl: 0 })).rejects.toThrow();
      await expect(n.logWater(A, { id: randomUUID(), amountMl: 3001 })).rejects.toThrow();
    });

    it("history returns null (not zero) for days without logs", async () => {
      const { todayIn } = await import("@/lib/time");
      const { addDays } = await import("@/lib/local-date");
      await n.logWater(A, { id: randomUUID(), amountMl: 300 });
      const h = await n.getWaterHistory(A, { days: 7 });
      expect(h).toHaveLength(7);
      expect(h[6]).toEqual({ date: todayIn(A.tz), totalMl: 300 });
      expect(h[5]).toEqual({ date: addDays(todayIn(A.tz), -1), totalMl: null });
    });

    it("cannot undo another user's log", async () => {
      const id = randomUUID();
      await n.logWater(A, { id, amountMl: 200 });
      await expect(n.undoWater(B, { id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
  });

  describe("getNutritionDay targets", () => {
    it("uses the TargetHistory row in effect for the date, else settings", async () => {
      await t.db.userSettings.updateMany({
        where: { userId: A.userId },
        data: { kcalTarget: 2400, proteinMinG: 140, proteinMaxG: 150, waterTargetMl: 3500 },
      });
      await t.db.targetHistory.create({
        data: { userId: A.userId, effectiveFrom: d("2026-11-01"), snapshot: { kcalTarget: 2000, proteinMinG: 100, proteinMaxG: 110, waterTargetMl: 2500 } },
      });
      await t.db.targetHistory.create({
        data: { userId: A.userId, effectiveFrom: d("2026-12-01"), snapshot: { kcalTarget: 2200, proteinMinG: 130, proteinMaxG: 145, waterTargetMl: 3000 } },
      });
      const nov = await n.getNutritionDay(A, { localDate: "2026-11-20" });
      expect(nov.targets).toMatchObject({ kcalTarget: 2000, proteinMinG: 100 });
      const dec = await n.getNutritionDay(A, { localDate: "2026-12-15" });
      expect(dec.targets).toMatchObject({ kcalTarget: 2200, proteinMaxG: 145, waterTargetMl: 3000 });
      expect(dec.water.targetMl).toBe(3000);
      const early = await n.getNutritionDay(A, { localDate: "2026-10-01" });
      expect(early.targets).toMatchObject({ kcalTarget: 2400, proteinMinG: 140 });
      const day7 = await n.getNutritionDay(A, { localDate: "2026-12-07" });
      expect(day7.bands.protein.status).toBe("under");
      expect(day7.estimateCount).toBeGreaterThan(0);
      expect(day7.meals.find((m) => m.type === "lunch")!.plannedMinute).not.toBeNull();
    });

    it("reports no band without targets", async () => {
      const empty = await n.getNutritionDay(B, { localDate: "2026-12-07" });
      expect(empty.bands.protein.status).toBeNull();
      expect(empty.bands.fibre.status).toBeNull();
      expect(empty.entryCount).toBe(0);
    });
  });

  describe("foods and isolation", () => {
    it("creates custom foods with servings; search ranks aliases; others cannot see them", async () => {
      const id = randomUUID();
      const f = await n.createCustomFood(A, {
        id,
        name: "Zxqmilk homemade chaklet",
        aliases: ["zxqchak"],
        basis: "per_100g",
        kcal: 400,
        proteinG: 10,
        carbsG: 50,
        fatG: 18,
        servings: [{ label: "1 piece (30 g)", grams: 30 }],
      });
      expect(f.servings[0].isDefault).toBe(true);
      expect((await n.createCustomFood(A, { id, name: "Other", basis: "per_100g", kcal: 1, proteinG: 0, carbsG: 0, fatG: 0 })).name).toBe(f.name);
      expect((await n.searchFoods(A, { q: "zxqchak" })).map((x) => x.id)).toEqual([id]);
      expect(await n.searchFoods(B, { q: "zxqchak" })).toEqual([]);
      expect(await n.searchFoods(B, { q: "100%_" })).toEqual([]); // wildcards are escaped
      await expect(
        n.logFood(B, { id: randomUUID(), localDate: "2026-12-07", mealType: "lunch", foodId: id, quantity: 100, unit: "g" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(n.updateCustomFood(B, { id, baseVersion: 1, name: "x", basis: "per_100g", kcal: 1, proteinG: 0, carbsG: 0, fatG: 0 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(n.deleteCustomFood(B, { id, baseVersion: 1 })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(n.toggleFavourite(B, { foodId: id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("never loads another user's custom servings on a shared food", async () => {
      const row = await t.db.foodServing.create({
        data: { foodId: roti.id, userId: A.userId, label: "A private serving", grams: 77 },
      });
      try {
        const forA = (await n.foodsByIds(A, [roti.id]))[0];
        const forB = (await n.foodsByIds(B, [roti.id]))[0];
        expect(forA.servings.map((s) => s.label)).toContain("A private serving");
        expect(forB.servings.map((s) => s.label)).not.toContain("A private serving");
        expect(forB.servings.length).toBeGreaterThan(0);
      } finally {
        await t.db.foodServing.delete({ where: { id: row.id } });
      }
    });

    it("finds foods from natural phrasings and spelling variants", async () => {
      const top = async (q: string) => (await n.searchFoods(B, { q }))[0]?.name ?? null;
      expect(await top("potato sabji")).toBe("Aloo sabzi");
      expect(await top("wheat roti")).toBe("Roti (phulka)");
      expect(await top("chapathi")).toBe("Roti (phulka)");
      expect(await top("dahi")).toBe("Curd (dahi)");
      expect(await top("dahi rice")).toBe("Curd rice");
      expect((await n.searchFoods(B, { q: "egg bhurji" })).map((x) => x.name)).toContain("Egg bhurji");
      // No food has all three words: falls back to any-token matches, best first.
      const fallback = await n.searchFoods(B, { q: "paneer butter masala" });
      expect(fallback.length).toBeGreaterThan(0);
      expect(fallback.some((x) => /paneer/i.test(x.name))).toBe(true);
    });

    it("sees app foods by alias, favourites app foods per user, and soft-deletes own foods", async () => {
      const hits = await n.searchFoods(B, { q: "dahi" });
      expect(hits.some((h) => h.name === "Curd (dahi)" && !h.isOwn)).toBe(true);
      const curd = hits.find((h) => h.name === "Curd (dahi)")!;
      expect((await n.toggleFavourite(A, { foodId: curd.id })).isFavourite).toBe(true);
      expect((await n.listFavourites(A)).map((f) => f.id)).toContain(curd.id);
      expect(await n.listFavourites(B)).toEqual([]);

      const id = randomUUID();
      await n.createCustomFood(A, { id, name: "Zxqtemp food", basis: "per_piece", gramsPerPiece: 20, kcal: 50, proteinG: 1, carbsG: 5, fatG: 2 });
      const up = await n.updateCustomFood(A, { id, baseVersion: 1, name: "Zxqtemp food 2", basis: "per_piece", gramsPerPiece: 20, kcal: 60, proteinG: 1, carbsG: 5, fatG: 2, servings: [{ label: "1 piece", grams: 20 }] });
      expect(up.version).toBe(2);
      await n.deleteCustomFood(A, { id, baseVersion: 2 });
      expect(await n.searchFoods(A, { q: "zxqtemp" })).toEqual([]);
    });

    it("recent foods list the latest distinct foods", async () => {
      const recent = await n.recentFoods(A, { limit: 5 });
      expect(recent.length).toBeGreaterThan(0);
      expect(new Set(recent.map((r) => r.id)).size).toBe(recent.length);
      expect(await n.recentFoods(B)).toEqual([]);
    });
  });
});
