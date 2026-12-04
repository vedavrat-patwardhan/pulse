import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("tool definitions", () => {
  it("limits strict grammar complexity and keeps definitions deterministic, streamed and user scoped", async () => {
    const { apiTools } = await import("@/modules/assistant/application/tools/api-defs");
    const tools = apiTools();
    expect(tools.map((t) => t.name)).toEqual([
      "get_today", "get_timeline", "update_timeline", "get_routines", "update_routine_item", "remove_routine_items", "add_routine_item", "search_foods",
      "log_meal", "log_water", "start_vacation", "end_vacation", "list_vacations", "get_summary", "search_exercises", "add_custom_exercise", "save_workout_flow",
    ]);
    expect(tools.filter((t) => !t.strict).map((t) => t.name)).toEqual(["update_timeline", "add_custom_exercise", "save_workout_flow"]);
    for (const t of tools) {
      expect(t.eager_input_streaming).toBe(true);
      const schema = JSON.stringify(t.input_schema);
      expect(schema).not.toMatch(/user_?id/i);
      expect(schema).not.toContain("$schema");
      expect((t.input_schema as { additionalProperties?: unknown }).additionalProperties).toBe(false);
    }
    expect(JSON.stringify(apiTools())).toBe(JSON.stringify(tools));
  });
});

describe("tool input schemas", async () => {
  const S = await import("@/modules/assistant/application/tools/schemas");
  const id = "0192f3a0-0000-7000-8000-000000000001";
  it("remove needs a title or a category and a valid time", () => {
    expect(S.removeRoutineItemsInput.safeParse({ title: "Snack", start: "16:00" }).success).toBe(true);
    expect(S.removeRoutineItemsInput.safeParse({ start: "16:00" }).success).toBe(false);
    expect(S.removeRoutineItemsInput.safeParse({ title: "Snack", start: "4pm" }).success).toBe(false);
  });
  it("update needs ids and rejects out-of-range numbers", () => {
    expect(S.updateRoutineItemInput.safeParse({ item_ids: [id], start: "17:45" }).success).toBe(true);
    expect(S.updateRoutineItemInput.safeParse({ item_ids: [], start: "17:45" }).success).toBe(false);
    expect(S.updateRoutineItemInput.safeParse({ item_ids: [id], duration_min: 0 }).success).toBe(false);
  });
  it("log_meal needs at least one item and validates units and ids", () => {
    expect(S.logMealInput.safeParse({ meal_type: "lunch", foods: [], custom_items: [] }).success).toBe(false);
    expect(S.logMealInput.safeParse({ meal_type: "lunch", foods: [{ food_id: id, quantity: 2, unit: "piece" }], custom_items: [] }).success).toBe(true);
    expect(S.logMealInput.safeParse({ meal_type: "brunch", foods: [], custom_items: [] }).success).toBe(false);
    expect(S.logMealInput.safeParse({ meal_type: "snack", foods: [{ food_id: "x", quantity: 1, unit: "g" }], custom_items: [] }).success).toBe(false);
  });
  it("water, vacation and summary bounds", () => {
    expect(S.logWaterInput.safeParse({ amount_ml: 250 }).success).toBe(true);
    expect(S.logWaterInput.safeParse({ amount_ml: 5000 }).success).toBe(false);
    expect(S.startVacationInput.safeParse({ start_date: "2026-12-07", end_date: "2026-12-13" }).success).toBe(true);
    expect(S.startVacationInput.safeParse({ start_date: "2026-02-30", end_date: "2026-03-01" }).success).toBe(false);
    expect(S.getSummaryInput.safeParse({ days: 31 }).success).toBe(false);
  });
});
