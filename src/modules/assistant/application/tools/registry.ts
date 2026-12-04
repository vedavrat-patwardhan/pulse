import { uuidv7 } from "uuidv7";
import { z } from "zod";
import type { Ctx } from "@/lib/context";
import { db } from "@/lib/db";
import { ConflictError, InvalidInputError, NotFoundError } from "@/lib/errors";
import { addDays, isLocalDate } from "@/lib/local-date";
import { plannedToInstant, todayIn } from "@/lib/time";
import { createCustomExercise, listExercises } from "@/modules/training/application/exercises";
import { listWorkoutsForDay } from "@/modules/training/application/sessions";
import { saveWorkoutFlow } from "@/modules/training/application/coach";
import { flowSchema } from "@/modules/training/domain/flow";
import { createCustomExerciseSchema } from "@/modules/training/schemas";
import { getSummaries } from "@/modules/analytics";
import { getDay } from "@/modules/day";
import { editDayTimeline } from "@/modules/day/application/timeline-edits";
import { foodsByIds, getNutritionDay, getWaterLogs, logFood, logWater, searchFoods } from "@/modules/nutrition";
import { macrosFor } from "@/modules/nutrition/domain/nutrition";
import { getCheckIn } from "@/modules/recovery";
import { parseRecurrence } from "@/modules/routine/domain/recurrence";
import { listTemplates } from "@/modules/routine";
import { getSleepRange } from "@/modules/sleep";
import { endVacation, listVacations, startVacation } from "@/modules/vacation";
import { parseHHMM, toHHMM } from "../../domain/hhmm";
import { describeRecurrence } from "../../domain/routine-match";
import { deleteAfterCreate, undoPayload, type UndoOp } from "../../domain/undo";
import { recordAction } from "../action-log";
import { addRoutineItem, removeRoutineItems, updateRoutineItems } from "../routine-ops";
import { clockOf, compact, r0, r1 } from "./format";
import * as S from "./schemas";

export type ToolContext = { ctx: Ctx; conversationId: string; now: Date };
export type ToolOutcome = { ok: boolean; result: unknown; summary: string; actionId?: string };

export type ToolDef = {
  name: string;
  /** Short label shown in the UI while the tool runs. */
  label: string;
  description: string;
  schema: z.ZodType;
  mutating: boolean;
  execute(raw: unknown, tc: ToolContext): Promise<ToolOutcome>;
};

type Run<I> = (input: I, tc: ToolContext & { today: string }) => Promise<{ result: unknown; summary: string; actionId?: string | null }>;

/** Wraps a typed tool: validates the model's input with Zod, runs it, and turns failures into tool errors the model can read. */
function defineTool<Sch extends z.ZodType>(def: {
  name: string;
  label: string;
  description: string;
  schema: Sch;
  mutating: boolean;
  run: Run<z.infer<Sch>>;
}): ToolDef {
  return {
    name: def.name,
    label: def.label,
    description: def.description,
    schema: def.schema,
    mutating: def.mutating,
    async execute(raw, tc) {
      const parsed = def.schema.safeParse(raw ?? {});
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
        return { ok: false, result: { error: `Invalid input. ${where}${issue?.message ?? "Check the arguments."}` }, summary: "That request wasn't valid" };
      }
      try {
        const out = await def.run(parsed.data, { ...tc, today: todayIn(tc.ctx.tz, tc.now) });
        return { ok: true, result: compact(out.result), summary: out.summary, ...(out.actionId ? { actionId: out.actionId } : {}) };
      } catch (err) {
        const message = toolErrorMessage(err);
        return { ok: false, result: { error: message }, summary: message };
      }
    },
  };
}

/** A message safe to show the model and the user. Unknown errors are logged without payloads and made generic. */
export function toolErrorMessage(err: unknown): string {
  if (err instanceof InvalidInputError || err instanceof NotFoundError) return err.message;
  if (err instanceof ConflictError) return "That changed somewhere else a moment ago. Please try again.";
  console.error("[tempo] tool failed:", err instanceof Error ? err.name : "unknown");
  return "Something went wrong running that. Please try again.";
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- read tools

const getToday = defineTool({
  name: "get_today",
  label: "Checking today",
  description:
    "Today's snapshot: the plan (each activity with planned start/end, actual times and status), nutrition totals against targets and per meal, water, last night's sleep, today's check-in, and vacation status. Call it before answering questions about today.",
  schema: S.getTodayInput,
  mutating: false,
  async run(_in, { ctx, today, now }) {
    const [day, nutrition, sleep, checkIn, vacations, workouts] = await Promise.all([
      getDay(ctx, today),
      getNutritionDay(ctx, { localDate: today }),
      getSleepRange(ctx, { from: today, to: today }),
      getCheckIn(ctx, today),
      listVacations(ctx),
      listWorkoutsForDay(ctx, today),
    ]);
    const night = sleep.days[0]?.night ?? null;
    const t = nutrition.targets;
    const result = {
      date: today,
      time: clockOf(now, today, ctx.tz),
      timezone: ctx.tz,
      vacation: vacations.current ? { active: true, from: vacations.current.startDate, to: vacations.current.endDate } : { active: false },
      plan: {
        routine: day.template?.name ?? null,
        activities: day.activities.map((a) => ({
          id: a.id,
          title: a.title,
          category: a.category,
          start: toHHMM(a.plannedStartMinute),
          end: toHHMM(a.plannedEndMinute),
          status: a.status,
          actualStart: clockOf(a.actualStartAt, today, ctx.tz),
          actualEnd: clockOf(a.actualEndAt, today, ctx.tz),
          optional: a.isOptional || undefined,
        })),
      },
      nutrition: {
        totals: { kcal: r0(nutrition.totals.kcal), proteinG: r1(nutrition.totals.proteinG), carbsG: r1(nutrition.totals.carbsG), fatG: r1(nutrition.totals.fatG), fibreG: nutrition.totals.fibreG === null ? null : r1(nutrition.totals.fibreG) },
        targets: { kcal: t.kcalTarget, proteinMinG: t.proteinMinG, proteinMaxG: t.proteinMaxG, fatMinG: t.fatMinG, fatMaxG: t.fatMaxG, fibreG: t.fibreTargetG },
        meals: nutrition.meals
          .filter((m) => m.entries.length > 0)
          .map((m) => ({ type: m.type, kcal: r0(m.totals.kcal), proteinG: r1(m.totals.proteinG), items: m.entries.map((e) => e.name) })),
        estimatedEntries: nutrition.estimateCount,
      },
      water: { totalMl: nutrition.water.totalMl, targetMl: nutrition.water.targetMl,
        entries: nutrition.water.logs.map((entry) => ({ ml: entry.amountMl, time: clockOf(new Date(entry.loggedAt), today, ctx.tz) })) },
      workouts: workouts.map((workout) => ({ name: workout.name ?? workout.kind, durationSec: workout.durationSec, start: clockOf(workout.startedAt, today, ctx.tz), end: clockOf(workout.endedAt, today, ctx.tz) })),
      sleep: night
        ? { durationMin: night.durationMin, bedtime: toHHMM(night.bedtimeMinute), wake: toHHMM(night.wakeMinute), quality: night.quality }
        : null,
      checkIn: checkIn
        ? { energy: checkIn.energy, mood: checkIn.mood, stress: checkIn.stress, soreness: checkIn.soreness, fatigue: checkIn.fatigue, motivation: checkIn.motivation, recovery: checkIn.recovery }
        : null,
    };
    return { result, summary: "Checked today's plan" };
  },
});

const getTimeline = defineTool({
  name: "get_timeline",
  label: "Reading the timeline",
  description: "Read one local day's timeline with activity IDs, categories, statuses, planned and actual times, and water entries. Use for day-specific changes when today's activity IDs are not in context or the user names a different date.",
  schema: S.getTimelineInput,
  mutating: false,
  async run({ date }, { ctx }) {
    const [day, water] = await Promise.all([getDay(ctx, date), getWaterLogs(ctx, date)]);
    return {
      result: {
        date,
        activities: day.activities.map((row) => ({
          id: row.id, title: row.title, category: row.category, status: row.status,
          start: toHHMM(row.plannedStartMinute), end: toHHMM(row.plannedEndMinute),
          actualStart: clockOf(row.actualStartAt, date, ctx.tz), actualEnd: clockOf(row.actualEndAt, date, ctx.tz),
        })),
        water: water.map((entry) => ({ ml: entry.amountMl, time: clockOf(new Date(entry.loggedAt), date, ctx.tz) })),
      },
      summary: `Read timeline for ${date}`,
    };
  },
});

const updateTimeline = defineTool({
  name: "update_timeline",
  label: "Updating your timeline",
  description: "Apply all requested edits to activities on one date (today by default). Use real day activity IDs. Record wake-up or other completed events at their actual starts, skip upcoming items the user is skipping, and move a planned activity to its reported new start. Omit duration for an instant or unknown completed duration, or to retain the original planned duration when moving. Going to the gym is a planned activity until the user says it started or finished. Water is logged separately via log_water and is already included in Timeline.",
  schema: S.updateTimelineInput,
  mutating: true,
  async run(input, { ctx, today, conversationId, now }) {
    const date = input.date ?? today;
    return db.$transaction(async (tx) => {
      const changes = await editDayTimeline(tx, ctx, date, input.changes, now);
      if (!changes.length) return { result: { date, changes: [] }, summary: "Those timeline changes are already saved" };
      const items = changes.map(({ action, row }) => ({
        action, title: row.title, status: row.status,
        time: clockOf(row.actualStartAt, date, ctx.tz) ?? toHHMM(row.plannedStartMinute),
      }));
      const summary = items.map(({ action, title, time }) => {
        if (action === "skip") return `Skipped ${title}`;
        return `${action === "move" ? "Moved" : action === "add" ? "Planned" : "Recorded"} ${title} at ${time}`;
      }).join(". ");
      const undo: UndoOp[] = [];
      const created = deleteAfterCreate("planned_activity", changes.filter(({ before }) => before === null).map(({ row }) => row));
      if (created) undo.push(created);
      const updated = changes.flatMap(({ before, row }) => before ? [{
        id: row.id, version: row.version,
        before: {
          plannedStartMinute: before.plannedStartMinute, plannedEndMinute: before.plannedEndMinute, rescheduledCount: before.rescheduledCount,
        },
      }] : []);
      if (updated.length) undo.push({ op: "revert_timeline", rows: updated });
      const actionId = await recordAction(tx, { userId: ctx.userId, conversationId, tool: "update_timeline", undo: undoPayload(...undo), summary });
      return { result: { date, changes: items }, summary, actionId };
    }, { timeout: 20_000, maxWait: 10_000 });
  },
});

const getRoutines = defineTool({
  name: "get_routines",
  label: "Reading your routines",
  description: "All routine templates with their items (id, title, category, start HH:MM, duration, recurrence summary). Use it to find item ids before updating or removing items.",
  schema: S.getRoutinesInput,
  mutating: false,
  async run(_in, { ctx }) {
    const templates = await listTemplates(ctx);
    const result = {
      routines: templates.map((t) => ({
        id: t.id,
        name: t.name,
        active: t.active,
        recurrence: describeRecurrence(parseRecurrence(t.recurrence)),
        items: t.items.map((i) => ({
          id: i.id,
          title: i.title,
          category: i.category,
          start: toHHMM(i.startMinute),
          durationMin: i.durationMin,
          optional: i.isOptional || undefined,
          fixed: i.isFixed || undefined,
        })),
      })),
    };
    return { result, summary: `Read ${plural(templates.length, "routine")}` };
  },
});

const searchFoodsTool = defineTool({
  name: "search_foods",
  label: "Searching foods",
  description:
    "Search the food database by name. Returns top matches with ids, per-100 g (or per-100 ml / per-piece) nutrition and serving options with kcal and protein per serving. Search before logging.",
  schema: S.searchFoodsInput,
  mutating: false,
  async run(input, { ctx }) {
    const foods = await searchFoods(ctx, { q: input.query, limit: input.limit ?? 5 });
    const result = {
      foods: foods.map((f) => ({
        id: f.id,
        name: f.name,
        brand: f.brand,
        per: f.basis === "per_100g" ? "100 g" : f.basis === "per_100ml" ? "100 ml" : `1 piece (${f.gramsPerPiece ?? "?"} g)`,
        kcal: f.kcal,
        proteinG: f.proteinG,
        estimate: f.dataQuality === "estimate",
        servings: f.servings.map((s) => {
          const m = macrosFor(f, s.grams);
          return { id: s.id, label: s.label, grams: s.grams, default: s.isDefault || undefined, kcal: r0(m.kcal), proteinG: r1(m.proteinG) };
        }),
      })),
    };
    return { result, summary: foods.length === 0 ? `No foods found for "${input.query}"` : `Found ${plural(foods.length, "food")} for "${input.query}"` };
  },
});

const listVacationsTool = defineTool({
  name: "list_vacations",
  label: "Checking vacations",
  description: "The current, upcoming and past vacations.",
  schema: S.listVacationsInput,
  mutating: false,
  async run(_in, { ctx }) {
    const v = await listVacations(ctx);
    const view = (x: { id: string; startDate: string; endDate: string; note: string | null }) => ({ id: x.id, from: x.startDate, to: x.endDate, note: x.note });
    return {
      result: { current: v.current ? view(v.current) : null, upcoming: v.upcoming.map(view), past: v.past.slice(0, 5).map(view) },
      summary: "Checked your vacations",
    };
  },
});

const getSummary = defineTool({
  name: "get_summary",
  label: "Looking at your recent days",
  description: "Daily summaries for the last N days (max 30): kcal, protein, water, sleep minutes, steps, training minutes, check-in average, weight and completed/planned counts. Missing data is omitted, never zero.",
  schema: S.getSummaryInput,
  mutating: false,
  async run(input, { ctx, today }) {
    const days = await getSummaries(ctx, { from: addDays(today, -(input.days - 1)), to: today });
    const result = {
      days: days
        .filter((d) => d.computed)
        .map((d) => ({
          date: d.date,
          kcal: d.kcal === null ? null : r0(d.kcal),
          proteinG: d.proteinG === null ? null : r1(d.proteinG),
          waterMl: d.waterMl,
          sleepMin: d.sleepMin,
          steps: d.steps,
          trainingMin: d.trainingMin,
          checkInAvg: d.checkInAvg,
          weightKg: d.weightKg,
          planned: d.plannedCount || null,
          completed: d.plannedCount ? d.completedCount : null,
        })),
    };
    return { result, summary: `Looked at the last ${plural(input.days, "day")}` };
  },
});

// ---------------------------------------------------------------- routine tools

const minuteOf = (hhmm: string): number => {
  const m = parseHHMM(hhmm);
  if (m === null) throw new InvalidInputError(`"${hhmm}" is not a time. Use HH:MM.`);
  return m;
};

const updateRoutineItem = defineTool({
  name: "update_routine_item",
  label: "Updating your routine",
  description:
    "Change the start, end, duration or title of routine items by id (one id per routine that contains the item). By default it also moves the matching not-yet-started activities in today's and future plans; completed or started ones are never touched. Returns what changed and an action id that can be undone.",
  schema: S.updateRoutineItemInput,
  mutating: true,
  async run(input, { ctx, conversationId, today }) {
    const res = await updateRoutineItems(ctx, {
      itemIds: input.item_ids,
      changes: {
        startMinute: input.start === undefined ? undefined : minuteOf(input.start),
        endMinute: input.end === undefined ? undefined : minuteOf(input.end),
        durationMin: input.duration_min,
        title: input.title,
      },
      applyToUpcoming: input.apply_to_upcoming ?? true,
      conversationId,
      today,
    });
    return { result: { changed: res.items, routines: res.templates, upcomingActivities: res.activities, upcomingDays: res.days }, summary: res.summary, actionId: res.actionId };
  },
});

const removeRoutineItemsTool = defineTool({
  name: "remove_routine_items",
  label: "Updating your routine",
  description:
    'Remove routine items that match a title and/or category (and optionally an exact start time) from ALL routine templates, or one template. Also removes matching not-yet-started activities from today\'s and future plans; completed, started or logged ones are never touched. Example: {"title":"Snack","start":"16:00"}. Returns counts and an undoable action id.',
  schema: S.removeRoutineItemsInput,
  mutating: true,
  async run(input, { ctx, conversationId, today }) {
    const res = await removeRoutineItems(ctx, {
      matcher: { title: input.title, category: input.category, startMinute: input.start === undefined ? undefined : minuteOf(input.start) },
      templateId: input.template_id,
      conversationId,
      today,
    });
    return {
      result: { removed: res.removedItems.map((i) => `${i.label} from ${i.template}`), routines: res.templates, upcomingActivities: res.activities, upcomingDays: res.days, note: res.removedItems.length === 0 ? res.summary : undefined },
      summary: res.summary,
      actionId: res.actionId,
    };
  },
});

const addRoutineItemTool = defineTool({
  name: "add_routine_item",
  label: "Updating your routine",
  description: "Add an item to one routine template or all active ones (and, by default, to today's and future plans built from them). Skips routines that already have the same title at that time.",
  schema: S.addRoutineItemInput,
  mutating: true,
  async run(input, { ctx, conversationId, today }) {
    const res = await addRoutineItem(ctx, {
      title: input.title,
      category: input.category,
      startMinute: minuteOf(input.start),
      durationMin: input.duration_min,
      isOptional: input.is_optional ?? false,
      templateId: input.template_id,
      applyToUpcoming: input.apply_to_upcoming ?? true,
      conversationId,
      today,
    });
    return { result: { routines: res.templates, upcomingActivities: res.activities, upcomingDays: res.days }, summary: res.summary, actionId: res.actionId };
  },
});

// ---------------------------------------------------------------- nutrition tools

const MEAL_LABEL = { breakfast: "breakfast", lunch: "lunch", snack: "a snack", dinner: "dinner", other: "a meal" } as const;

const logMeal = defineTool({
  name: "log_meal",
  label: "Logging your meal",
  description:
    "Log foods to a meal (breakfast, lunch, snack, dinner, other) on a date (default today). Use `foods` for database foods (ids from search_foods; unit serving/g/ml/piece) and `custom_items` only for foods not in the database (your own kcal/macro estimate, always marked as an estimate). Returns per-item kcal and protein and the totals.",
  schema: S.logMealInput,
  mutating: true,
  async run(input, { ctx, conversationId, today }) {
    const date = input.local_date ?? today;
    if (!isLocalDate(date) || date > addDays(today, 1) || date < addDays(today, -60)) {
      throw new InvalidInputError("I can log meals from the last 60 days up to tomorrow.");
    }
    const views = new Map((await foodsByIds(ctx, input.foods.map((f) => f.food_id))).map((f) => [f.id, f]));

    type Planned = { id: string; run: () => Promise<unknown> };
    const planned: Planned[] = [];
    for (const f of input.foods) {
      const food = views.get(f.food_id);
      if (!food) throw new InvalidInputError("One of those foods isn't in the database. Search for it first.");
      let servingId: string | null = null;
      if (f.unit === "serving") {
        const serving = f.serving_id ? food.servings.find((s) => s.id === f.serving_id) : (food.servings.find((s) => s.isDefault) ?? food.servings[0]);
        if (!serving) throw new InvalidInputError(`${food.name} has no serving size. Use grams${food.basis === "per_piece" ? " or pieces" : ""} instead.`);
        servingId = serving.id;
      }
      const id = uuidv7();
      planned.push({
        id,
        run: () => logFood(ctx, { id, localDate: date, mealType: input.meal_type, foodId: f.food_id, quantity: f.quantity, unit: f.unit, servingId }),
      });
    }
    for (const c of input.custom_items) {
      const id = uuidv7();
      planned.push({
        id,
        run: () =>
          logFood(ctx, {
            id,
            localDate: date,
            mealType: input.meal_type,
            custom: { name: c.name, kcal: c.kcal, proteinG: c.protein_g, carbsG: c.carbs_g, fatG: c.fat_g, fibreG: c.fibre_g ?? null },
            quantity: 1,
            unit: "serving",
          }),
      });
    }

    const logged: string[] = [];
    let failure: unknown = null;
    for (const p of planned) {
      try {
        await p.run();
        logged.push(p.id);
      } catch (err) {
        failure = err;
        break;
      }
    }
    const rows = logged.length
      ? await db.mealEntry.findMany({
          where: { userId: ctx.userId, id: { in: logged }, deletedAt: null },
          select: { id: true, version: true, quantity: true, unit: true, customName: true, kcal: true, proteinG: true, carbsG: true, fatG: true, isEstimate: true, foodId: true },
          orderBy: { loggedAt: "asc" },
        })
      : [];
    const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((n, r) => n + f(r), 0);
    const anyEstimate = rows.some((r) => r.isEstimate);
    const approx = anyEstimate ? "≈" : "";
    const summary = `Logged ${MEAL_LABEL[input.meal_type]}: ${plural(rows.length, "item")}, ${approx}${r0(sum((r) => r.kcal))} kcal, ${approx}${r0(sum((r) => r.proteinG))} g protein`;

    let actionId: string | undefined;
    if (rows.length > 0) {
      const op = deleteAfterCreate("meal_entry", rows.map((r) => ({ id: r.id, version: r.version })));
      actionId = await recordAction(db, { userId: ctx.userId, conversationId, tool: "log_meal", summary, undo: undoPayload(...(op ? [op] : [])) });
    }
    if (failure) {
      // Some items were logged before the failure: say exactly what happened rather than hide it.
      const reason = toolErrorMessage(failure);
      throw new InvalidInputError(rows.length > 0 ? `${reason} ${plural(rows.length, "item")} before that ${rows.length === 1 ? "was" : "were"} logged and can be undone.` : reason);
    }
    const nameOf = (r: (typeof rows)[number]) => r.customName ?? views.get(r.foodId ?? "")?.name ?? "Food";
    const result = {
      mealType: input.meal_type,
      date,
      items: rows.map((r) => ({ name: nameOf(r), quantity: r.quantity, unit: r.unit, kcal: r0(r.kcal), proteinG: r1(r.proteinG), estimate: r.isEstimate })),
      totals: { kcal: r0(sum((r) => r.kcal)), proteinG: r1(sum((r) => r.proteinG)), carbsG: r1(sum((r) => r.carbsG)), fatG: r1(sum((r) => r.fatG)) },
      allEstimates: rows.length > 0 && rows.every((r) => r.isEstimate),
    };
    return { result, summary, actionId };
  },
});

const logWaterTool = defineTool({
  name: "log_water",
  label: "Logging water",
  description: "Log water in millilitres (1 glass is about 250 ml). Call once per distinct drinking event. Sum servings from the same event. Use the time field whenever the user gives a time, for example time=09:30 for 9:30 a.m. The date field alone does not set the time. Omit time only to log at the current time.",
  schema: S.logWaterInput,
  mutating: true,
  async run(input, { ctx, conversationId, today, now }) {
    if (input.date && input.date !== today && !input.time) throw new InvalidInputError("What time did you drink it?");
    const date = input.date ?? today;
    const at = input.time ? plannedToInstant(date, parseHHMM(input.time)!, ctx.tz) : now;
    if (at > now) throw new InvalidInputError("That drinking time is in the future.");
    const log = await logWater(ctx, { id: uuidv7(), amountMl: input.amount_ml, at });
    const total = (await getWaterLogs(ctx, log.localDate)).reduce((n, l) => n + l.amountMl, 0);
    const summary = `Logged ${input.amount_ml} ml of water${input.time ? ` at ${input.time}` : ""} (${total} ml ${log.localDate === today ? "today" : `on ${log.localDate}`})`;
    const actionId = await recordAction(db, {
      userId: ctx.userId,
      conversationId,
      tool: "log_water",
      summary,
      undo: undoPayload({ op: "soft_delete", table: "water_log", rows: [{ id: log.id, version: 1 }] }),
    });
    return { result: { loggedMl: input.amount_ml, date: log.localDate, time: clockOf(at, log.localDate, ctx.tz), totalTodayMl: log.localDate === today ? total : undefined, totalForDateMl: total }, summary, actionId };
  },
});

const searchExercises = defineTool({
  name: "search_exercises",
  label: "Searching exercises",
  description: "Find catalog exercises by name, equipment or muscle. Return real IDs to use for workout steps.",
  schema: z.object({ query: z.string().trim().min(1).max(80) }),
  mutating: false,
  async run({ query }, { ctx }) {
    const matches = await listExercises(ctx, { search: query, limit: 12 });
    const result = matches.map(({ id, name, kind, equipment, loadType }) => ({ id, name, kind, equipment, loadType }));
    return { result, summary: plural(result.length, "exercise") };
  },
});

const addExercise = defineTool({
  name: "add_custom_exercise",
  label: "Adding an exercise",
  description: "Add an exercise to the user's private library when the user explicitly requests it and the catalog has no exact match. Search first.",
  schema: createCustomExerciseSchema,
  mutating: true,
  async run(input, { ctx, conversationId }) {
    const existing = await listExercises(ctx, { search: input.name, limit: 20 });
    const match = existing.find((exercise) => exercise.name.toLowerCase() === input.name.toLowerCase());
    if (match) return { result: match, summary: `${match.name} is already in the library` };
    return db.$transaction(async (tx) => {
      const exercise = await createCustomExercise(ctx, input, tx);
      const summary = `Added ${exercise.name} to your exercise library`;
      const actionId = await recordAction(tx, {
        userId: ctx.userId, conversationId, tool: "add_custom_exercise", summary,
        undo: undoPayload({ op: "soft_delete", table: "exercise", rows: [{ id: exercise.id, version: exercise.version }] }),
      });
      return { result: { id: exercise.id, name: exercise.name }, summary, actionId };
    });
  },
});

const saveWorkout = defineTool({
  name: "save_workout_flow",
  label: "Building a playable workout",
  description: "Save one playable workout when the user asks for a timer, workout sequence or custom session. Keep the explicit times, reps and rests exactly. Use one step for a continuous activity. RestSec follows the preceding step and also applies between its sets. The tool returns a link to review and play.",
  schema: flowSchema,
  mutating: true,
  async run(flow, { ctx, conversationId }) {
    return db.$transaction(async (tx) => {
      const workout = await saveWorkoutFlow(ctx, flow, tx);
      const summary = `Saved ${workout.name} · ${plural(flow.steps.length, "step")}`;
      const actionId = await recordAction(tx, {
        userId: ctx.userId, conversationId, tool: "save_workout_flow", summary,
        undo: undoPayload({ op: "soft_delete", table: "session_template", rows: [{ id: workout.id, version: 1 }] }),
      });
      return { result: { id: workout.id, name: workout.name, href: `/train/programme/templates/${workout.id}` }, summary, actionId };
    });
  },
});

// ---------------------------------------------------------------- vacation tools

const startVacationTool = defineTool({
  name: "start_vacation",
  label: "Setting your vacation",
  description: "Start vacation mode for an inclusive date range (YYYY-MM-DD). It can begin today or in the future. Overlapping an existing vacation is rejected.",
  schema: S.startVacationInput,
  mutating: true,
  async run(input, { ctx, conversationId }) {
    const v = await startVacation(ctx, { id: uuidv7(), startDate: input.start_date, endDate: input.end_date, note: input.note ?? null });
    const summary = `Vacation set for ${v.startDate} to ${v.endDate}`;
    const actionId = await recordAction(db, {
      userId: ctx.userId,
      conversationId,
      tool: "start_vacation",
      summary,
      undo: undoPayload({ op: "soft_delete", table: "vacation", rows: [{ id: v.id, version: v.version }] }),
    });
    return { result: { id: v.id, from: v.startDate, to: v.endDate }, summary, actionId };
  },
});

const endVacationTool = defineTool({
  name: "end_vacation",
  label: "Ending your vacation",
  description: "End the vacation that covers today (or the one with the given id). Past days stay as vacation; the days from today on go back to your routine.",
  schema: S.endVacationInput,
  mutating: true,
  async run(input, { ctx, conversationId }) {
    const before = (await listVacations(ctx)).current;
    if (!before || (input.vacation_id && before.id !== input.vacation_id)) {
      return { result: { ended: false, note: "No vacation covers today." }, summary: "No vacation to end" };
    }
    const after = await endVacation(ctx, { id: before.id });
    if (!after) return { result: { ended: false, note: "No vacation covers today." }, summary: "No vacation to end" };
    const summary = "Ended your vacation";
    const op: UndoOp = { op: "restore_vacation", id: before.id, version: after.version, endDate: before.endDate };
    const actionId = await recordAction(db, { userId: ctx.userId, conversationId, tool: "end_vacation", summary, undo: undoPayload(op) });
    return { result: { ended: true, wasFrom: before.startDate, wasTo: before.endDate }, summary, actionId };
  },
});

// Keep the order fixed: the tools array is part of the cached prompt prefix.
export const TOOLS: readonly ToolDef[] = [
  getToday,
  getTimeline,
  updateTimeline,
  getRoutines,
  updateRoutineItem,
  removeRoutineItemsTool,
  addRoutineItemTool,
  searchFoodsTool,
  logMeal,
  logWaterTool,
  startVacationTool,
  endVacationTool,
  listVacationsTool,
  getSummary,
  searchExercises,
  addExercise,
  saveWorkout,
];

export const TOOL_BY_NAME: ReadonlyMap<string, ToolDef> = new Map(TOOLS.map((t) => [t.name, t]));
