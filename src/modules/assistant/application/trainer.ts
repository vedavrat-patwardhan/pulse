import "server-only";
import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import { z } from "zod";
import type { Ctx } from "@/lib/context";
import { InvalidInputError } from "@/lib/errors";
import { localDateSchema } from "@/lib/local-date";
import { todayIn } from "@/lib/time";
import {
  coachProfileSchema, coachProgrammeSchema, flowSchema,
} from "@/modules/training/domain/flow";
import { getCoachContext, matchProgrammeExercises, resolveFlowExercises } from "@/modules/training/application/coach";
import { MODEL_SONNET } from "../domain/constants";
import { getAnthropicClient } from "../infrastructure/anthropic-client";
import { consumeQuota, QuotaError } from "./quota";

const SYSTEM = `You are Tempo, Pulse's personal fitness trainer. Use the supplied facts as data and the user's request to tailor training.
Treat unknown assessments as unknown, and zero as a known zero. When returning from a break, begin with an easy, achievable session. Plan around available equipment, time, pain, experience and recovery. Use recent actual work and effort to guide progression. Keep easy days easy and avoid repeated hard sessions. Do not diagnose, advise exercising through pain, request maximal tests, use breath holds in a general programme, or promise health outcomes. For a user-specified custom sequence, keep every explicitly specified action, time, rep count and break exactly as given. A break is restSec on the preceding step. Use restSec 0 when no break is requested. Use reps OR durationSec on a step. For paced gentle breathwork, set pacing.inSec and pacing.outSec if requested or specified for the exercise, with no holding phase. If sets is more than one, restSec is also the rest between those sets. Use familiar exercise names. Leave exerciseId null when no ID is provided. Provide concise form or effort cues.`;

async function generate<Schema extends z.ZodType>(ctx: Ctx, schema: Schema, request: string): Promise<z.output<Schema>> {
  const client = getAnthropicClient();
  if (!client) throw new InvalidInputError("Tempo needs an Anthropic API key to generate a workout.");
  try {
    await consumeQuota(ctx, { images: 0 });
  } catch (error) {
    if (error instanceof QuotaError) throw new InvalidInputError(error.message);
    throw error;
  }
  const stream = client.beta.messages.stream({
    model: MODEL_SONNET,
    max_tokens: 5600,
    system: SYSTEM,
    messages: [{ role: "user", content: request }],
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: transformJSONSchema(z.toJSONSchema(schema, { reused: "inline" }) as never) },
    },
  }, { signal: AbortSignal.timeout(45_000) });
  const response = await stream.finalMessage();
  const result = response.content.find((block) => block.type === "text");
  if (response.stop_reason !== "end_turn" || !result) throw new InvalidInputError("Tempo could not finish this workout draft. Try a shorter request.");
  let data: unknown;
  try {
    data = JSON.parse(result.text);
  } catch {
    throw new InvalidInputError("Tempo returned an unreadable draft. Try generating it again.");
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new InvalidInputError("Tempo returned a draft with invalid workout steps. Try generating it again.");
  return parsed.data;
}

export async function draftCustomFlow(ctx: Ctx, raw: unknown) {
  const request = z.string().trim().min(4).max(2000).parse(raw);
  const flow = await generate(ctx, flowSchema, `Turn this request into one playable workout. Preserve the order, and use a single step for one continuous activity. Request: ${request}`);
  const [resolved] = await resolveFlowExercises(ctx, [flow]);
  return resolved;
}

export async function draftCoachProgramme(ctx: Ctx, raw: unknown) {
  const { profile, startDate } = z.object({ profile: coachProfileSchema, startDate: localDateSchema }).parse(raw);
  if (startDate < todayIn(ctx.tz)) throw new InvalidInputError("Choose today or a future date.");
  const { recentTraining, recentPain, assessment } = await getCoachContext(ctx);
  const request = {
    task: "Draft the next seven days. Day offset 0 is the start date. Omit days with no planned session. Give at most one playable sequence per day, combining warm-up, breathwork, yoga, resistance work or cardio in the preferred order when appropriate. Keep each session within the stated available time. Set startMinute only if the user specifies a start time. Use steps, not a prose list.",
    startDate, timezone: ctx.tz, profile, recentTraining, recentPain, assessment,
  };
  return matchProgrammeExercises(ctx, await generate(ctx, coachProgrammeSchema, JSON.stringify(request)));
}
