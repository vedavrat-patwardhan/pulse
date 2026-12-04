import { z } from "zod";
import { transformJSONSchema } from "@anthropic-ai/sdk/lib/transform-json-schema";
import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { TOOLS } from "./registry";

// These schemas make Anthropic's combined strict grammar exceed its complexity limit.
const locallyValidatedTools = new Set(["update_timeline", "add_custom_exercise", "save_workout_flow"]);

/**
 * Tool definitions sent to the API. Deterministic (fixed order, derived once) because they are part of the
 * cached prefix. `strict: true` guarantees schema-valid inputs (constraints strict mode can't express are moved
 * into descriptions by the SDK's transform and enforced by our own Zod validation). `eager_input_streaming`
 * streams inputs as they are generated, which turns off server-side validation, so every call is re-validated.
 */
function build(): BetaTool[] {
  return TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    strict: !locallyValidatedTools.has(t.name),
    eager_input_streaming: true,
    input_schema: transformJSONSchema(z.toJSONSchema(t.schema, { reused: "inline" }) as never) as BetaTool["input_schema"],
  }));
}

let cached: BetaTool[] | undefined;
export const apiTools = (): BetaTool[] => (cached ??= build());

/** The definitions for `names` only, in the registry's fixed order (identical sets give identical, cacheable prefixes). */
export const apiToolsNamed = (names: ReadonlySet<string>): BetaTool[] => apiTools().filter((t) => names.has(t.name));
