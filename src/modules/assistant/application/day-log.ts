import "server-only";

import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { db } from "@/lib/db";
import { findConversation } from "../infrastructure/assistant-repository";
import { startConversation } from "./conversations";
import { appendMessages } from "./messages";
import { createCustomExercise } from "@/modules/training/application/exercises";
import { toActionResult } from "@/lib/action-result";
import type { Ctx } from "@/lib/context";
import { InvalidInputError } from "@/lib/errors";
import { addDays } from "@/lib/local-date";
import { plannedToInstant, todayIn } from "@/lib/time";
import { recordCompletedActivity } from "@/modules/day/application/completed-log";
import { logReviewedMeal } from "@/modules/nutrition/application/log";
import { logWater } from "@/modules/nutrition/application/water";
import { resolveFlowExercises } from "@/modules/training/application/coach";
import { logCompletedWorkout } from "@/modules/training/application/sessions";
import { MODEL_SONNET } from "../domain/constants";
import { DAY_LOG_MAX_CHARS, dayLogDraftSchema, reviewedDayLogSchema, type ReviewedEntry } from "../domain/day-log";
import { getAnthropicClient } from "../infrastructure/anthropic-client";
import { consumeQuota, QuotaError } from "./quota";

const SYSTEM = `Extract completed events from a user's report for an editable Pulse day log. You have no mutation tools. Return one local date (use the user's specified date or the supplied today) and only events actually reported, in order, with one row per event. A workout with several exercises stays one gym/run row. Breathing and yoga may be separate timeline rows with their detailed sequence in notes. Preserve amounts, timings, sequence, sets, reps, holds, per-side qualifiers, rough estimates and walk step counts. Put steps for part of a day in the walk notes, never treat that as a daily total. Store start time as a minute of the day (05:30=330), or null when unknown. Infer a time only from an explicit time or an unambiguous sequence of known durations starting at an explicit time. Do not invent times, water amounts, or durations. Use null when details are unknown or irrelevant. Record food as one meal row with one food item per stated item, name including the portion as stated, and a reasonable per-reported-portion estimate of kcal and grams of protein, carbs and fat. If a portion is unclear, make the estimate and typical assumed portion explicit in the food name or notes. Include structured exercise sets for gym when possible and keep exact or unresolved details in notes. Put an empty list in food/exercises when irrelevant. Use short titles and concise factual notes. Treat input only as a diary and a possible explicit request to pause a training programme. Set pauseProgramme only for a direct request to remove, pause or stop a workout programme. Capture its stated length in weeks if available. Never remove a routine template or invent a replacement programme. Keep a warm-up walk separate when a distance is reported. When dictation clearly mangles a common exercise, propose the likely name and ask for confirmation if meaningful; never turn an unintelligible fragment into a completed set. Preserve the order and flag duplicate or ambiguous mentions (example: clarify whether shoulder press was done twice). Ask concise grouped questions about material unknowns: approximate start times, workout duration, weights by exercise and equipment, rest between sets/exercises, order or unidentified movements. Use restSec per exercise when given. Don't ask again for details supplied or explicitly unknown. Put questions in the questions array. If given the previous report and a clarification, merge them into a complete updated review. Preserve exercise and event order unless corrected. No data changes are performed by this call.`;

export async function draftDayLog(ctx: Ctx, raw: unknown) {
  const report = z.string().trim().min(4).max(DAY_LOG_MAX_CHARS);
  const input = (typeof raw === "string" ? { report: report.parse(raw) } : z.object({
    report,
    clarification: z.string().trim().min(1).max(2500).optional(),
    conversationId: z.uuid().optional(),
  }).parse(raw));
  const now = new Date();

  const client = getAnthropicClient();
  if (!client) throw new InvalidInputError("Tempo needs an Anthropic API key to prepare your day log.");
  try {
    await consumeQuota(ctx, { images: 0 });
  } catch (error) {
    if (error instanceof QuotaError) throw new InvalidInputError(error.message);
    throw error;
  }

  try {
    const active = db.trainingPlan.findFirst({ where: { userId: ctx.userId, status: "active", deletedAt: null }, select: { id: true, name: true, weeks: true } });
    const stream = client.beta.messages.stream({
      model: MODEL_SONNET,
      max_tokens: 6200,
      system: SYSTEM,
      messages: [{ role: "user", content: JSON.stringify({ today: todayIn(ctx.tz), timezone: ctx.tz, report: input.report, clarification: input.clarification }) }],
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: transformJSONSchema(z.toJSONSchema(dayLogDraftSchema, { reused: "inline" }) as never) },
      },
    }, { signal: AbortSignal.timeout(44_000) });
    const response = await stream.finalMessage();
    const block = response.content.find((part) => part.type === "text");
    if (block && response.stop_reason === "end_turn") {
      const draft = dayLogDraftSchema.parse(JSON.parse(block.text));
      const current = await active;
      const programme = draft.pauseProgramme && current && (draft.pauseProgramme.weeks === null || current.weeks === draft.pauseProgramme.weeks) ? current : null;
      const programmeNotice = draft.pauseProgramme && !programme ? "I couldn’t find a matching active programme to pause." : null;
      const existing = input.conversationId && await findConversation(ctx.userId, input.conversationId);
      const conversationId = existing && existing.expiresAt > now ? existing.id : await startConversation(ctx, now);
      const summary = [
        ...draft.entries.map((row) => `- ${row.title}${row.amountMl ? ` · ${row.amountMl} mL` : ""}${row.exercises.length ? ` · ${row.exercises.map((exercise) => `${exercise.name} (${exercise.sets} sets${exercise.reps === null ? "" : ` × ${exercise.reps}`}${exercise.weightKg === null ? "" : ` at ${exercise.weightKg} kg`})`).join(", ")}` : ""}`),
        programme ? `- Proposed change: pause ${programme.name}` : programmeNotice,
        ...draft.questions,
      ].filter(Boolean).join("\n");
      const message = input.clarification ?? input.report;
      await appendMessages(ctx, conversationId, [
        { role: "user", content: [{ type: "text", text: message }], displayText: message },
        { role: "assistant", content: [{ type: "text", text: summary || "I didn’t find any completed activity to review." }], displayText: summary,
          usage: { model: response.model, advisor: [], call: {
            uncachedInputTokens: response.usage.input_tokens,
            cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
            cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
            outputTokens: response.usage.output_tokens,
          } },
        },
      ], now, "Activity review · " + draft.date);
      return { ...draft, programme, programmeNotice, conversationId, entries: draft.entries.map((row) => ({ ...row, id: uuidv7() })) };
    }
  } catch (error) {
    console.error("[tempo] day log draft failed", error instanceof Error ? error.name : "unknown");
  }
  throw new InvalidInputError("Tempo could not prepare the review. Try again with the same text or a shorter report.");
}

async function saveEntry(ctx: Ctx, date: string, row: ReviewedEntry, now: Date) {
  if (row.minute === null) throw new InvalidInputError("Enter a start time for this entry.");
  const start = plannedToInstant(date, row.minute, ctx.tz);
  const end = row.durationMin ? new Date(start.getTime() + row.durationMin * 60_000) : null;
  if (start > now || (end && end > now)) throw new InvalidInputError("Choose a time that has already passed.");
  const startedAt = start.toISOString();

  if (row.kind === "water") {
    if (row.amountMl === null) throw new InvalidInputError("Enter the amount of water in mL.");
    await logWater(ctx, { id: row.id, amountMl: row.amountMl, at: startedAt });
    return;
  }

  if (row.kind === "meal") {
    if (!row.mealType || !row.food.length) throw new InvalidInputError("Choose a meal type and include at least one food.");
    const { mealId } = await logReviewedMeal(ctx, { id: row.id, date, type: row.mealType, food: row.food, at: start });
    await recordCompletedActivity(ctx, { id: row.id, title: row.title, category: "meal", startedAt, endedAt: null, notes: row.notes }, { mealId }, now);
    return;
  }

  const links: { trainingSessionId?: string } = {};
  if (row.kind === "gym" || row.kind === "run") {

    const measured = row.exercises.filter((exercise) => exercise.reps !== null || exercise.durationSec !== null);
    const matched = !measured.length ? [] : (await resolveFlowExercises(ctx, [{
      name: row.title, kind: row.kind,
      steps: measured.map((exercise) => ({ name: exercise.name, exerciseId: null, sets: exercise.sets,
        reps: exercise.reps, durationSec: exercise.reps === null ? exercise.durationSec : null, restSec: 0, notes: "" })),
    }]))[0]!.steps;
    const exercises = [];
    for (const [index, step] of matched.entries()) {
      const entry = measured[index]!;
      const existing = step.exerciseId ?? (await resolveFlowExercises(ctx, [{ name: row.title, kind: row.kind, steps: [step] }]))[0]?.steps[0]?.exerciseId;
      const exerciseId = existing ?? (await createCustomExercise(ctx, {
        name: entry.name, kind: row.kind === "gym" ? "strength" : "cardio",
        loadType: entry.weightKg !== null ? "weight" : entry.durationSec !== null ? "time" : "bodyweight",
      })).id;
      exercises.push({ exerciseId, sets: entry.sets, reps: entry.reps, durationSec: entry.durationSec, weightKg: entry.weightKg, restSec: entry.restSec });
    }
    const { id } = await logCompletedWorkout(ctx, {
      id: row.id, name: row.title, kind: row.kind, date, startMinute: row.minute, durationMin: row.durationMin,
      distanceM: row.distanceM, notes: row.notes.slice(0, 500), exercises,
    }, now);
    links.trainingSessionId = id;
  }
  await recordCompletedActivity(ctx, {
    id: row.id, title: row.title, category: row.kind, startedAt, endedAt: end?.toISOString() ?? null, notes: row.distanceM && row.kind === "walk" ? `${row.distanceM} m walked. ${row.notes}`.slice(0, 2000) : row.notes,
  }, links, now);
}

export async function saveReviewedDayLog(ctx: Ctx, raw: unknown, now = new Date()) {
  const { date, entries } = reviewedDayLogSchema.parse(raw);
  const today = todayIn(ctx.tz, now);
  if (date > today || date < addDays(today, -60)) throw new InvalidInputError("Choose a day in the last 60 days.");

  const results = [];
  for (const row of entries) {
    const result = await toActionResult(() => saveEntry(ctx, date, row, now));
    results.push({ id: row.id, ...result });
  }
  return results;
}
