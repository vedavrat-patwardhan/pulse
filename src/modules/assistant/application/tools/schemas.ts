import { z } from "zod";
import { localDateSchema } from "@/lib/local-date";
import { ROUTINE_CATEGORIES } from "@/modules/routine/domain/categories";
import { timelineEditSchema } from "@/modules/day/schemas";

// Input schemas of Tempo's tools. They are converted to JSON Schema for the API (strict: true) and also
// used to validate every tool call on our side. No tool takes a user id: the verified ctx is the only identity.
// Keep optional fields few (strict mode limits them across all tools).

const hhmm = z
  .string()
  .regex(/^([01]?\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM")
  .describe('24-hour clock time, "HH:MM", for example "16:00"');
const date = localDateSchema.describe('Local date "YYYY-MM-DD"');

export const getTodayInput = z.object({});
export const getTimelineInput = z.object({ date });
export const updateTimelineInput = z.object({
  date: date.optional(),
  changes: z.array(timelineEditSchema).min(1).max(30).describe("One change per item. Use complete for an existing item, log for an unplanned completed activity, move to keep an item at a new time, add to plan a new item, or skip an upcoming item."),
});
export const getRoutinesInput = z.object({});

export const updateRoutineItemInput = z.object({
  item_ids: z.array(z.uuid()).min(1).max(30).describe("Ids of the routine items to change (from get_routines), one per routine that has the item."),
  start: hhmm.optional().describe("New start time."),
  end: hhmm.optional().describe("New end time (sets the duration). Do not combine with duration_min."),
  duration_min: z.number().int().min(1).max(1440).optional().describe("New duration in minutes."),
  title: z.string().trim().min(1).max(120).optional().describe("New title."),
  apply_to_upcoming: z
    .boolean()
    .optional()
    .describe("Also change matching not-yet-started activities in today's and future plans. Defaults to true."),
});
export type UpdateRoutineItemInput = z.infer<typeof updateRoutineItemInput>;

export const removeRoutineItemsInput = z
  .object({
    title: z.string().trim().min(1).max(120).optional().describe('Item title to match, case-insensitive, whole words ("snack" matches "Snack" and "Evening snack").'),
    category: z.enum(ROUTINE_CATEGORIES).optional().describe("Item category to match."),
    start: hhmm.optional().describe("Only items that start at exactly this time."),
    template_id: z.uuid().optional().describe("Limit to one routine template. Omit to remove from ALL templates."),
  })
  .refine((v) => v.title !== undefined || v.category !== undefined, { message: "Give a title or a category to match." });
export type RemoveRoutineItemsInput = z.infer<typeof removeRoutineItemsInput>;

export const addRoutineItemInput = z.object({
  title: z.string().trim().min(1).max(120),
  category: z.enum(ROUTINE_CATEGORIES),
  start: hhmm,
  duration_min: z.number().int().min(1).max(1440),
  is_optional: z.boolean().optional().describe("Optional items don't count against the day if skipped. Defaults to false."),
  template_id: z.uuid().optional().describe("Add to this one template. Omit to add to every active template."),
  apply_to_upcoming: z.boolean().optional().describe("Also add to today's and future plans already built from those templates. Defaults to true."),
});
export type AddRoutineItemInput = z.infer<typeof addRoutineItemInput>;

export const searchFoodsInput = z.object({
  query: z.string().trim().min(1).max(80).describe('Food name, for example "roti" or "paneer bhurji".'),
  limit: z.number().int().min(1).max(10).optional().describe("How many matches (default 5)."),
});
export type SearchFoodsToolInput = z.infer<typeof searchFoodsInput>;

const MEAL_TYPES = ["breakfast", "lunch", "snack", "dinner", "other"] as const;

export const logMealInput = z
  .object({
    meal_type: z.enum(MEAL_TYPES),
    local_date: date.optional().describe("Defaults to today."),
    foods: z
      .array(
        z.object({
          food_id: z.uuid().describe("Id from search_foods."),
          quantity: z.number().positive().max(100_000).describe("How many units. 2 rotis = quantity 2 with unit piece or serving."),
          unit: z.enum(["serving", "g", "ml", "piece"]),
          serving_id: z.uuid().optional().describe('A serving id from search_foods (for unit "serving"). Omit to use the default serving.'),
        }),
      )
      .max(12)
      .describe("Foods found in the database."),
    custom_items: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          kcal: z.number().min(0).max(10_000).describe("Total kcal for this item as eaten."),
          protein_g: z.number().min(0).max(1000),
          carbs_g: z.number().min(0).max(1000),
          fat_g: z.number().min(0).max(1000),
          fibre_g: z.number().min(0).max(1000).optional(),
        }),
      )
      .max(12)
      .describe("Foods NOT in the database, with your own estimate. Always marked as estimates."),
  })
  .refine((v) => v.foods.length + v.custom_items.length > 0, { message: "Log at least one item." });
export type LogMealInput = z.infer<typeof logMealInput>;

export const logWaterInput = z.object({
  amount_ml: z.number().int().min(1).max(3000),
  time: hhmm.optional().describe("Local time the water was drunk, in 24-hour HH:MM. Include it when stated."),
  date: date.optional().describe("Local calendar date. Defaults to today."),
});
export type LogWaterToolInput = z.infer<typeof logWaterInput>;

export const startVacationInput = z.object({
  start_date: date,
  end_date: date.describe("Last day of the vacation (inclusive)."),
  note: z.string().trim().max(300).optional(),
});
export type StartVacationToolInput = z.infer<typeof startVacationInput>;

export const endVacationInput = z.object({
  vacation_id: z.uuid().optional().describe("Omit to end the vacation that covers today."),
});
export type EndVacationToolInput = z.infer<typeof endVacationInput>;

export const listVacationsInput = z.object({});

export const getSummaryInput = z.object({ days: z.number().int().min(1).max(30).describe("How many days back, ending today.") });
export type GetSummaryInput = z.infer<typeof getSummaryInput>;
